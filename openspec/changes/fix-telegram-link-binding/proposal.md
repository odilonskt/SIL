## Why

O vínculo de uma conta do SaaS a um usuário do Telegram (`/vincular` + `/confirmar`) pode ser tomado por qualquer
pessoa que conheça o e-mail da vítima, sem senha e sem 2FA. Verificado em `packages/backend/src/modules/telegram-bot/`:

- `telegram-bot.service.ts:263` gera o código por e-mail com `randomInt(100000, 1000000)`: 900 mil valores, só dígitos.
- `:295-299` (`confirmCode`) busca o código por `findUnique({ codeHash })`, **global**: não confere quem pediu o
  código, então qualquer `telegramId` confirma o código de qualquer conta.
- `:431-439` (`storeLinkCode`) só apaga o código anterior **do mesmo `userId`**. Um atacante que dispara `/vincular`
  para N e-mails de terceiros deixa N códigos pendentes ao mesmo tempo, e cada chute em `/confirmar` acerta algum
  deles com chance de cerca de N/900 mil.
- Não existe limite de tentativas nem de pedidos: `telegram-bot.controller.ts:34` isenta a rota dos dois throttlers
  (`@SkipThrottle({ default: true, 'api-key': true })`) de propósito, porque os updates chegam dos IPs do próprio
  Telegram; o limite por `telegramId` nunca foi feito no serviço. Cada `/vincular` ainda **envia um e-mail à vítima**
  (`mail.sendTelegramLinkCodeEmail`, `:266`): serve de mail-bomb.
- Quem acerta recebe `/divulgar`, `/gerarlink` e `/stats` com as credenciais e o plano da vítima
  (`requireLinkedUser`, `:413-429`).

Severidade ALTA. Quem sente: qualquer usuário que tenha conta com e-mail conhecido, e o dono do produto (publicação em
nome da vítima, consumo da cota do plano dela).

Duas fraquezas BAIXAS no mesmo módulo, exploráveis só com uma requisição assinada capturada:

- `discord-bot/infrastructure/discord-signature.verifier.ts` (`verify`, linhas 16-36) valida a assinatura Ed25519 sobre
  `timestamp + corpo`, mas **nunca olha o valor do `timestamp`**: uma interação capturada vale para sempre.
- `telegram-bot.service.ts` `handleUpdate` (`:79`) não guarda o `update_id`: o mesmo update reentregue é processado
  duas vezes.

**Correções de fato frente ao briefing** (o código foi relido):
- O código do **link do painel** (`createDeepLinkCode`, `:209-213`) usa `randomBytes(16)` (128 bits); só o código por
  e-mail é fraco. O vínculo do Discord (`discord-bot.service.ts:36-43`) também usa 128 bits e não tem fluxo por e-mail,
  então não é afetado.
- No Discord, o verificador tem 37 linhas; o trecho citado como "~178" não existe, o ponto é `verify` (`:16-36`).
- **Gravar o `telegramId` solicitante no código não basta sozinho.** No ataque descrito, o atacante é o próprio
  solicitante, então o código ficaria ligado ao `telegramId` dele e o chute passaria. O que fecha o ataque é a soma de:
  um único código pendente por `telegramId`, 8+ caracteres, tentativas limitadas por `telegramId` e pedidos limitados
  por `telegramId` e por e-mail. A ligação ao solicitante protege o código de uma vítima que **de fato** pediu o vínculo
  contra chutes de outros usuários. Ver `design.md`.

## What Changes

- O código enviado por e-mail passa a ser **ligado ao `telegramId` que fez `/vincular`**: só esse `telegramId` o
  confirma. Para os demais, o código é indistinguível de um inexistente ("Código inválido ou expirado.").
- Cada `telegramId` tem **no máximo um código pendente por e-mail**; um novo `/vincular` invalida o anterior.
- O código por e-mail passa a ter **8 caracteres alfanuméricos** (alfabeto sem caracteres ambíguos), gerado com CSPRNG.
- **Tentativas de confirmação limitadas por `telegramId`** (Redis): 5 erros em 15 min travam o `telegramId` por 1 h.
  Vale para `/confirmar` e para `/start <código>`.
- **`/vincular` limitado** por `telegramId` e por e-mail (3 por hora cada), com a mesma resposta genérica de hoje: não
  revela se o e-mail existe e não envia e-mail além do limite.
- Discord: o verificador rejeita `X-Signature-Timestamp` com mais de 5 minutos de diferença do relógio do servidor.
- Telegram: `update_id` já visto nas últimas 24 h é descartado (Redis `SET NX EX`).
- Um cliente Redis compartilhado (`shared/redis`) para esses contadores; a change `harden-api-keys-and-pii-retention`
  o reutiliza.
- Fora de escopo: trocar o fluxo por OAuth do Telegram (Login Widget); 2FA no vínculo; unificar o vínculo do Discord;
  rotacionar o `TELEGRAM_WEBHOOK_SECRET`; mudar o limite global de IP (continua isento, ver acima).

## Capabilities

### New Capabilities
- `telegram-account-linking`: o vínculo Telegram-conta só se completa por quem pediu o código, com código forte,
  tentativas e pedidos limitados.
- `bot-webhook-replay-protection`: reentrega e replay de webhook assinado do Telegram e do Discord não têm efeito.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de bots -->

## Impact

- `packages/backend/src/modules/telegram-bot/telegram-bot.service.ts` (+ novo `telegram-bot.service.spec.ts`; hoje o
  módulo só tem `telegram-product-wizard.service.spec.ts`), `telegram-bot.module.ts`, `telegram-bot.controller.ts` (sem
  mudar o `@SkipThrottle`).
- `packages/backend/src/modules/discord-bot/infrastructure/discord-signature.verifier.ts` e seu `.spec.ts` (os testes
  atuais assinam com `timestamp = '1234567890'`, de 2009: passam a usar o instante atual).
- Novo `packages/backend/src/modules/shared/redis/` (módulo global que expõe um único cliente `ioredis` criado de
  `REDIS_URL`, já declarada em `config/env.schema.ts:25`).
- `packages/backend/prisma/schema.prisma` e uma migration aditiva: `TelegramLinkCode.telegramId String?` com
  `@@index([telegramId])`. A migration também apaga os códigos ainda não usados (`usedAt IS NULL`), que vivem no máximo
  15 min, para que nenhum código antigo sem `telegramId` seja aceito por qualquer um depois do deploy.
- `packages/backend/src/modules/shared/mail/mail.service.ts` (texto do e-mail) e `HELP_TEXT` do bot: de "123456" para o
  novo formato.
- Sem variável de ambiente nova. Coordenação: a change `harden-compose-network-exposure` põe senha no Redis, e o
  cliente lê a senha da própria `REDIS_URL`; nada a fazer aqui.
