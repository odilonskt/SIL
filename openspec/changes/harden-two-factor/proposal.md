# Proposal

## Why

O 2FA por TOTP (`auth/two-factor.service.ts`) tem uma falha que o derruba por completo e quatro lacunas de força bruta e replay, todas conferidas no código:

1. **`POST /auth/2fa/setup` desliga o 2FA sem senha nem código (alta).** `TwoFactorService.setup` grava o segredo novo **e** `twoFactorEnabled: false` (`two-factor.service.ts:28-34`), e a rota (`auth.controller.ts:124-128`) só exige a sessão. Com um cookie de sessão roubado, o atacante chama `setup` e o 2FA da vítima deixa de existir; o próximo login dela vai só com a senha. Pior: o segredo antigo é sobrescrito, então um app autenticador já configurado deixa de funcionar.
2. **Sem bloqueio por usuário (média).** O único limite do passo de código é por IP, 5 por minuto (`auth.controller.ts:102-107`). Um atacante com a senha e vários IPs tenta códigos sem teto por conta. Os códigos TOTP têm 6 dígitos.
3. **TOTP sem anti-replay (média).** `verifyCode` aceita o mesmo código quantas vezes quiser dentro da janela (`two-factor.service.ts:95`).
4. **Código de backup consumível em dobro (média).** `verifyCode` faz `findUnique` e depois `update` sem condição (`two-factor.service.ts:100-111`); dois requests simultâneos com o mesmo código de backup passam os dois.
5. **`pendingToken` reutilizável por 5 minutos (média).** O token do passo intermediário (`auth.service.ts:81-85`) não tem identificador nem uso único; `completeTwoFactorLogin` (`auth.service.ts:91-119`) o aceita de novo enquanto não expira.

Quem sente: qualquer usuário que ativou 2FA e teve a sessão ou o `pendingToken` expostos, e o time de suporte quando uma conta com 2FA é tomada.

Correções de fato em relação ao pedido original: `two-factor.service.ts:100-111` é na verdade `100-112` (o `update` termina na linha 111 e o `return true` na 112); o resto das referências conferiu.

## What Changes

- `setup` passa a guardar o segredo **pendente** (nova coluna `twoFactorPendingSecret`, criptografada) sem tocar em `twoFactorEnabled` nem em `twoFactorSecret`. Só `enable`, com um código válido do segredo pendente, promove o pendente a ativo.
- `setup` exige reautenticação: a senha da conta (quando a conta tem senha) e, quando o 2FA já está ativo, também um código atual (TOTP ou backup). Esta exigência de senha também quando o 2FA está desligado é uma ampliação deste spec: sem ela, quem rouba a sessão ativaria o 2FA no aparelho dele e trancaria o dono para fora.
- `enable` deixa de aceitar código contra o segredo ativo: sem segredo pendente responde 400.
- Contador de falhas por `userId` no Redis (5 falhas em 15 minutos bloqueiam por até 15 minutos, resposta 429), aplicado dentro de `verifyCode` e à senha de `setup`, portanto vale para o login em dois passos e para a reautenticação.
- Anti-replay do TOTP: nova coluna `twoFactorLastStep`; só se aceita um código de step maior que o último aceito, de forma atômica.
- Consumo atômico do código de backup: `updateMany` com `usedAt: null` e confirmação de `count === 1`.
- `pendingToken` ganha `jti` e é de uso único (consumido no Redis depois que o código é aceito).
- Os novos campos nunca saem nas respostas da API (`sanitizeUser` passa a removê-los).
- Fora de escopo: exigir código para `POST /auth/2fa/disable` (hoje só a senha), bloqueio por usuário no `disable`, 2FA para contas sem senha (a senha não existe; fica a limitação abaixo), e-mail de aviso ao ativar/desativar o 2FA, e trocar o algoritmo de hash dos códigos de backup.

Limitação a sinalizar: conta criada só por login social não tem senha. Com 2FA desligado, `setup` não tem o que pedir nessa conta; com 2FA ligado, pede o código. A proteção plena dessas contas depende de `fix-oauth-account-takeover` e de uma futura reautenticação por provedor.

## Capabilities

### New Capabilities
- `two-factor-authentication`: configuração, ativação e verificação do segundo fator (reautenticação, bloqueio, anti-replay, uso único).

### Modified Capabilities
(nenhuma; `oauth-account-linking`, da change `fix-oauth-account-takeover`, já usa o mesmo desafio de 2FA e se beneficia sem mudar de contrato)

## Impact

- **Backend**: `packages/backend/src/modules/auth/` (`two-factor.service.ts`, `auth.service.ts`, `auth.controller.ts`, `dto/two-factor.dto.ts`, `auth.module.ts`, specs), novo `packages/backend/src/modules/shared/redis/` (módulo e serviço de contagem de tentativas e de "consumir uma vez", reaproveitado por `harden-auth-input-policy`), `prisma/schema.prisma`.
- **Migration**: uma, aditiva (duas colunas nullable em `User`). Ver `design.md`; nunca `migrate reset`.
- **Env**: nenhuma variável nova; usa `REDIS_URL`, já declarada em `config/env.schema.ts` (opcional). Num host Windows o valor deve usar `127.0.0.1`.
- **Frontend**: o formulário que chama `POST /auth/2fa/setup` precisa enviar a senha (e o código quando o 2FA já está ativo). Grupo 4 das tarefas.
- **API**: `POST /auth/2fa/setup` passa a exigir corpo (mudança de contrato, só o frontend do projeto a consome).

## Ordem recomendada entre as changes de `auth/`

1. Arquivar `fix-session-token-uniqueness`.
2. `fix-oauth-account-takeover` (extrai `issueTwoFactorChallenge`, onde esta change põe o `jti`; se for executada antes, aplicar o `jti` direto em `login`).
3. **`harden-two-factor` (esta)**: cria o serviço de Redis que as demais reutilizam.
4. `enforce-account-deactivation`.
5. `harden-auth-input-policy` (depende do serviço de contagem criado aqui).
6. `split-auth-service`, só depois das quatro correções: o refactor preserva comportamento e seus testes de caracterização (`completeTwoFactorLogin`, `disableTwoFactor`) devem fixar o comportamento já corrigido, não o vulnerável.
