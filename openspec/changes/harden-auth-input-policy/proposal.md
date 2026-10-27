# Proposal

## Why

A entrada de autenticação deixa três coisas vazarem ou escaparem do controle, todas conferidas no código:

1. **Enumeração de usuários.**
   - `register` responde `409 Usuário já existe` para e-mail cadastrado (`auth/auth.service.ts:166-167`) e `201` com sessão para e-mail novo: qualquer um descobre quem tem conta.
   - `login` responde rápido quando o e-mail não existe ou a conta não tem senha (`auth.service.ts:61-63` lança antes de qualquer hash) e leva o tempo de um Argon2 quando existe (`verifyPassword`, linha 65): a diferença de tempo diz se o e-mail está cadastrado, mesmo com a mesma mensagem `Credenciais inválidas`.
   - `forgotPassword` devolve a mesma mensagem, mas só no caminho "usuário existe" faz a transação no banco e **aguarda** o envio do e-mail (`auth.service.ts:374-397`); o caminho "não existe" volta na hora. A diferença de tempo vaza a existência.
2. **Política de senha fraca e sem teto.** `RegisterDto.password` (`auth/dto/register.dto.ts:11`), `ResetPasswordDto.password` e `ChangePasswordDto.newPassword` têm `@MinLength(6)` e nenhum `@MaxLength`. O frontend já exige 8 (`register-form.tsx`, `reset-password-form.tsx`, `change-password-form.tsx`), então o backend é o elo mais fraco. Sem teto, o corpo aceita senha de dezenas de KB (o `LoginDto`, `ChangePasswordDto.currentPassword` e `DisableTwoFactorDto.password` também não têm). O custo do Argon2 depende sobretudo de memória e iterações, não do tamanho da senha, e não medi o impacto de uma senha de ~100 KB; o teto se justifica como limite de entrada e política (128 caracteres cobrem frases-senha longas), não como DoS comprovado.
3. **Limite só por IP.** Todas as rotas de auth usam `@Throttle` padrão por IP, 5 por minuto (`auth.controller.ts:59,80,103,144,156,167`). Quem tem muitos IPs tenta senhas de um e-mail sem teto por conta, e despeja e-mails de redefinição na caixa de alguém.

Quem sente: o usuário cuja existência de conta é descoberta (e que vira alvo de phishing e de força bruta dirigida) e todo cadastro feito com uma senha de 6 caracteres.

Correções de fato em relação ao pedido original: as referências `auth.service.ts:166-167`, `:61-63`, `:374-396` e `register.dto.ts:11` conferem (o bloco de `forgotPassword` vai até a linha 397). O `LoginDto` não tem `MinLength` e **não deve** ter (contas antigas com 6 caracteres precisam continuar entrando).

## What Changes

- **Registro com resposta única.** `POST /auth/register` passa a responder `202` com a mesma mensagem genérica para e-mail novo e para e-mail já cadastrado, e **deixa de abrir sessão** (nenhum cookie). Nos dois casos calcula o hash da senha uma vez e envia o mesmo e-mail ("recebemos um pedido de cadastro; se foi você, entre; se já tem conta, use 'Esqueci minha senha'"), sem aguardar o envio. Uma colisão de unicidade numa corrida (`P2002`) é tratada como "já existe", nunca como erro 500. O usuário novo passa a entrar pelo login logo depois.
- **Login com tempo equivalente.** Para e-mail inexistente ou conta sem senha, `login` executa `verifyPassword` contra um hash Argon2 fictício (gerado uma vez, com os mesmos parâmetros dos hashes reais, nunca persistido nem logado) antes de responder `Credenciais inválidas`.
- **Esqueci a senha com tempo equivalente.** `forgotPassword` devolve a resposta sem aguardar a criação do token nem o envio do e-mail; o trabalho roda em segundo plano, com erro registrado no log (o `catch` de hoje é preservado).
- **Senha de 10 a 128 caracteres** em `RegisterDto.password`, `ResetPasswordDto.password` e `ChangePasswordDto.newPassword`; `@MaxLength(128)` (sem mínimo) em `LoginDto.password`, `ChangePasswordDto.currentPassword` e `DisableTwoFactorDto.password`. E-mail com no máximo 254 caracteres nos DTOs de login, registro e esqueci-a-senha.
- **Limite por e-mail além do por IP**, no Redis (serviço criado em `harden-two-factor`): login, 10 falhas em 15 minutos, depois 429 igual para e-mail existente ou não; registro e esqueci-a-senha, 3 pedidos por hora por e-mail, com a **mesma resposta genérica** depois do limite (sem criar conta, sem token, sem e-mail). A chave usa o SHA-256 do e-mail em minúsculas, nunca o e-mail em claro.
- **Frontend** (grupo 3): tela de cadastro passa a levar ao login com aviso; formulários de cadastro, redefinição e troca de senha passam a exigir 10 a 128 caracteres.
- Fora de escopo: verificação de e-mail no cadastro (change futura `add-email-verification`), normalizar a caixa do e-mail no banco (hoje `Ana@x.com` e `ana@x.com` são contas diferentes; o limite usa minúsculas só para não ser contornado por variação de caixa), CAPTCHA, validar senha contra listas de senhas vazadas, lockout por IP além do `@Throttle` atual, e trocar a mensagem de `changePassword`/`disableTwoFactor`.

Limitação a sinalizar: o caminho "e-mail novo" faz escritas no banco (usuário, perfil, plano, auditoria) que o caminho "já existe" não faz. A diferença é de milissegundos, bem menor que o Argon2 executado nos dois; igualar por completo exigiria uma fila. Registrado em `design.md`.

## Capabilities

### New Capabilities
- `auth-input-policy`: respostas e tempos de cadastro, login e redefinição que não revelam se um e-mail existe; política de senha; limites por e-mail.

### Modified Capabilities
(nenhuma)

## Impact

- **Backend**: `auth/auth.service.ts`, `auth/auth.controller.ts`, `auth/dto/{register,login,reset-password,change-password,forgot-password,two-factor}.dto.ts`, `auth/utils/password.util.ts` (hash fictício), `shared/mail/mail.service.ts` (um método), specs correspondentes.
- **API**: `POST /auth/register` muda de contrato (de `201` + cookie + usuário para `202` + mensagem). Consumidor conhecido: o frontend do projeto.
- **Banco / migrations**: nenhuma. **Env**: nenhuma nova (usa `REDIS_URL` e `FRONTEND_URL`).
- **Frontend**: `components/auth/{auth-provider,register-form,reset-password-form}.tsx`, `components/settings/change-password-form.tsx`, `messages/`.
- **Docs**: `docs/TESTING.md` cita `/register`; conferir se o fluxo descrito ainda vale.

## Ordem recomendada entre as changes de `auth/`

1. Arquivar `fix-session-token-uniqueness`.
2. `fix-oauth-account-takeover`.
3. `harden-two-factor` (cria o serviço de Redis que esta change reutiliza; **pré-requisito**).
4. `enforce-account-deactivation`.
5. **`harden-auth-input-policy` (esta)**.
6. `split-auth-service`, só depois das quatro correções: o refactor preserva comportamento, e `register`, `login` e `forgotPassword` mudam aqui; os testes de caracterização dele devem fixar o comportamento já corrigido.
