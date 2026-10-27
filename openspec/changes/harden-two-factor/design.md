# Design

## Decisão 1: segredo pendente em coluna própria

Alternativas para não derrubar o 2FA em `setup`:

| Opção | Contras |
|---|---|
| Guardar o segredo pendente no Redis com TTL | Mais um estado volátil; se o Redis reiniciar, o usuário refaz o QR (aceitável), mas `enable` passa a depender do Redis |
| **Coluna `twoFactorPendingSecret` (escolhida)** | Uma migration aditiva; fica no mesmo lugar do segredo ativo, criptografada pelo mesmo `CredentialCryptoService` |

`setup` grava só o pendente; `enable` valida o código contra o pendente e, numa `$transaction`, move pendente para `twoFactorSecret`, limpa o pendente, liga `twoFactorEnabled`, grava `twoFactorLastStep` com o step aceito e recria os códigos de backup. `disable` limpa também o pendente e o `twoFactorLastStep`.

## Decisão 2: contadores no Redis, falhando fechado

O Redis já é dependência dura da API (o `ThrottlerStorageRedisService` em `app.module.ts` falha a requisição se ele cair, com `enableOfflineQueue: false`). Por isso o contador de falhas, o "consumir uma vez" do `pendingToken` e (em `harden-auth-input-policy`) os limites por e-mail usam o Redis e **falham fechados**: erro do Redis nunca vira login aceito.

Novo `shared/redis/`: `RedisModule` + `AttemptLimiterService` (cliente `ioredis` criado do `REDIS_URL`, mesmo padrão de `health.service.ts`; `ioredis` já é dependência) com:

- `isBlocked(key, limit)`: `GET` do contador e compara.
- `registerFailure(key, windowSeconds)`: `INCR` e, se o valor voltou 1, `EXPIRE`.
- `reset(key)`: `DEL`.
- `claimOnce(key, ttlSeconds)`: `SET key 1 NX EX ttl`, `true` só para o primeiro.

Chaves (dois pontos, padrão do projeto): `auth:2fa:fail:<userId>` e `auth:2fa:pending:<jti>`.

Parâmetros: 5 falhas, janela de 15 minutos, como constantes nomeadas no `TwoFactorService`. Janela fixa a partir da primeira falha (simples e previsível). Resposta de bloqueio: `HttpException` 429 com mensagem genérica, sem dizer quanto falta.

Risco aceito: o bloqueio por usuário permite a um terceiro com a senha da vítima travar o login em dois passos dela por até 15 minutos (negação de serviço dirigida). O ganho (impedir adivinhar o código) pesa mais; a vítima ainda recupera pelo código de backup assim que a janela acaba.

## Decisão 3: quando consumir o `pendingToken`

Duas opções: queimar o token na primeira tentativa (erro de digitação obriga a refazer a senha) ou queimar só no sucesso. Escolhida a segunda: o bloqueio por usuário já limita as tentativas, e queimar em qualquer tentativa pioraria a experiência sem ganho real de segurança. A ordem em `completeTwoFactorLogin` fica: validar JWT e `purpose` → `isBlocked` → verificar código (TOTP anti-replay ou backup atômico) → `claimOnce(jti)` → carregar usuário → `finishLogin`.

## Decisão 4: anti-replay atômico do TOTP

Guardar o último step aceito e aceitar só step maior. A gravação é condicional e atômica: `user.updateMany({ where: { id, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] }, data: { twoFactorLastStep: step } })` e conferir `count === 1`. Duas requisições simultâneas com o mesmo código: só uma passa.

**A conferir pelo executor**: a API do `otplib` 13 instalada (`verify({ secret, token })` hoje devolve `{ valid }`). É preciso obter dela o step aceito (por exemplo um `delta` ou `timeStep` no resultado, ou calcular `Math.floor(Date.now() / 1000 / 30)` somado ao deslocamento da janela de tolerância). Não consegui inspecionar o `dist` do pacote ao escrever este spec; se a API não expuser o step, testar os steps vizinhos (`-1, 0, +1`) com o `verify` de uma janela de tolerância zero, até achar o que valida.

## Decisão 5: reautenticação do `setup`

`password` e `code` opcionais no DTO e exigidos pelo serviço conforme o estado: conta com senha sempre exige `password`; 2FA ativo exige também `code`. Faltando o que é exigido: 400 `Informe a senha atual e, com o 2FA ativo, o código`. Senha errada: 401 `Senha incorreta` e conta como falha no mesmo contador por usuário (para o atacante com cookie não adivinhar a senha por aqui). Conta sem senha e 2FA desligado: sem reautenticação possível (limitação sinalizada na proposta).

## Migration

Duas colunas nullable em `User`: `twoFactorPendingSecret TEXT`, `twoFactorLastStep INTEGER` (o step TOTP atual é da ordem de 5,8 milhões, cabe em `Int`). Aditiva, sem default, sem backfill. Gerar com `prisma migrate dev --create-only`, aplicar com `prisma migrate deploy`. Se o Prisma propuser **reset** por drift, abortar e investigar; nunca aceitar, nunca `migrate reset`, nunca apagar migrations. Reverter o código basta; as colunas podem ficar.

## `sanitizeUser`

Hoje remove só `password` e `twoFactorSecret` (`auth.service.ts:507-510`). As duas colunas novas entram nessa remoção; sem isso, `GET /auth/me` devolveria o segredo pendente criptografado.
