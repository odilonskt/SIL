# Design

## Decisão 1: como tornar o registro à prova de enumeração

Enquanto o cadastro devolver sessão para e-mail novo e erro para e-mail existente, qualquer resposta diferente revela a existência. Alternativas:

| Opção | Contras |
|---|---|
| Manter o `409` e só limitar a taxa | Não resolve a enumeração, só a encarece |
| Fluxo completo de verificação de e-mail (conta só nasce depois do link) | Mudança grande (tokens, telas); é a change futura `add-email-verification` |
| **Resposta única `202` sem sessão, mesmo e-mail nos dois casos (escolhida)** | O usuário novo precisa entrar pelo login depois de cadastrar |

Com a resposta única, o e-mail enviado é o mesmo texto nos dois casos (não há dois modelos para um observador de caixa de entrada distinguir) e instrui: "se foi você, entre com sua senha; se já tem conta, use Esqueci minha senha". A conta nova continua podendo entrar logo (e-mail ainda não verificado; isso é tratado em `fix-oauth-account-takeover` com `emailVerifiedAt`).

Corrida: duas requisições simultâneas para o mesmo e-mail novo; a segunda falha com `P2002` (unicidade de `email`). Tratar como "já existe": mesma resposta, mesmo e-mail, sem 500.

Tempo: nos dois caminhos roda o hash Argon2 da senha enviada, antes de consultar o banco; o e-mail é disparado sem aguardar. Sobra a diferença das escritas no banco do caminho "novo" (milissegundos). Eliminar por completo pede fila/worker; não compensa agora e fica registrado como limitação.

## Decisão 2: hash fictício no login

`verifyPassword(hashFicticio, senha)` quando o usuário não existe ou não tem senha. O hash é gerado uma vez, de forma preguiçosa, com `hashPassword` sobre bytes aleatórios (mesmos parâmetros dos reais, então o mesmo custo); fica em memória do processo, nunca em disco, log ou banco. Usuários com hash legado bcrypt têm tempo diferente dos Argon2 até serem migrados no próximo login (`isLegacyHash`); é um resíduo conhecido e que desaparece sozinho.

## Decisão 3: segundo plano em `forgotPassword`

Para o tempo não depender da existência, a resposta volta antes da transação de token e do envio do e-mail. Opções: fila BullMQ (já existe no projeto para automação, mas é pesado para isso) ou trabalho solto com `catch` que registra no log (escolhida). Risco: se o processo cair entre a resposta e o envio, o e-mail não sai e o usuário pede de novo. Aceitável para este fluxo. Os testes devem provar que a promessa de `forgotPassword` resolve mesmo com o envio pendente.

## Decisão 4: limites por e-mail

Reaproveita `AttemptLimiterService` (`harden-two-factor`), com chaves `auth:login:fail:<hash>`, `auth:register:hit:<hash>` e `auth:forgot:hit:<hash>`, em que `<hash>` é o SHA-256 do e-mail em minúsculas e sem espaços (nenhum e-mail em claro no Redis). O limite por IP do `@Throttle` continua valendo.

- **Login**: conta só falhas (senha errada ou usuário inexistente); sucesso zera. Depois de 10 falhas em 15 minutos responde 429, igual exista ou não o e-mail (o contador não depende de a conta existir). Risco aceito: um terceiro pode travar o login de um e-mail por até 15 minutos (negação de serviço dirigida), o custo de impedir força bruta distribuída. O limite é maior que o do 2FA (10 contra 5) justamente porque este caminho é mais exposto a esse abuso.
- **Registro e esqueci-a-senha**: depois de 3 pedidos por hora para o mesmo e-mail a resposta continua a genérica (`202` e `200`), mas nada é criado ou enviado. Um `429` aqui contaria ao atacante que o limite pegou (e a quem fez pedidos recentes); a resposta única não dá esse sinal e é mais simples de testar. O usuário legítimo que pede de novo dentro da hora só espera o e-mail anterior.
- Erro do Redis falha fechado: a rota rejeita, nunca ignora o limite.

## Política de senha

10 a 128 caracteres para senha **nova** (cadastro, reset, troca). Login só ganha `@MaxLength(128)`: sem mínimo, para não trancar contas antigas. Quem tem hoje senha com mais de 128 caracteres (permitida até agora) perde o login por senha e recupera pelo reset, cujo DTO aceita até 128. Risco baixo, mas deve constar da nota de release.
