## Why

A issue #73 descreve a integração TikTok Shop com um callback público frágil, um `state` reutilizável, um
`refreshToken` guardado e nunca usado, e nenhum teste no código de assinatura. Evidência verificada em
`packages/backend/src/modules/automation/tiktok-shop/` nesta branch:

- **Callback quebra com 500 em vez de redirecionar.** `tiktok-shop.controller.ts` `callback` (`:25-30`) recebe
  `code`/`state` como `@Query()` sem validação; `tiktok-shop.service.ts` `handleCallback` (`:64-102`) chama
  `this.verifyState(state)` **antes** do `try/catch` que envolve `exchangeCode`. `verifyState` (`:243-268`) faz
  `state.split('.')`: com `state` ausente (`undefined`), isso lança `TypeError` fora de qualquer `try`, e o
  `@Public()`/`async callback` deixa a exceção virar 500 em vez do redirect `?tiktok=invalid_state` que o resto do
  método já produz para um `state` presente mas inválido. Com `code` ausente, nada lança, mas
  `exchangeCode(undefined)` (`:199-223`) monta a URL com `encodeURIComponent(undefined)` — a string literal
  `"undefined"` vai pro TikTok como `auth_code`, um request fadado a falhar sem nunca ter sido validado antes.
- **Erro do callback nunca é logado.** `handleCallback`'s `catch` (`:99-101`) devolve o redirect de erro sem
  nenhum `this.logger`/`console` — falha de troca de código, de criptografia ou de banco desaparece sem rastro.
- **Token sem refresh.** `TikTokCredential.refreshToken` (`:17-20`) é salvo em `exchangeCode` e nunca lido de volta:
  `listEligibleProducts` (`:104-147`) e `generateProductLink` (`:149-183`) usam só `accessToken`; expirado, a
  chamada falha com uma mensagem genérica ("Não foi possível...") até o usuário reconectar manualmente.
- **`state` reutilizável.** `signState` (`:230-241`) embute um `nonce` (`randomBytes(8)`) no payload assinado, mas
  `verifyState` nunca o registra como usado — o mesmo `state` (capturado de um log, de um proxy, ou reenviado por
  engano) funciona quantas vezes quiser dentro dos 10 minutos de `STATE_TTL_MS`. `RedisService.claimOnce` (uso único
  via `SET NX`, `redis.service.ts:21-28`) já existe no repo e já é usado para dedupe em
  `affiliate-links.service.ts`/`products.service.ts` — nunca foi aplicado aqui.
- **Sem teste algum.** `find packages/backend/src/modules/automation/tiktok-shop -iname "*.spec.ts"` não devolve
  nada.
- **Conexão TIKTOK_SHOP aceita em post/campanha que sempre falha.** `publishers/tiktok-shop.publisher.ts` sempre
  devolve `{ success: false }` (por design: TikTok Shop não tem broadcast de mensagem). Nem
  `sales-posts.service.ts` `create` nem `campaigns.service.ts` `create` recusam uma conexão `TIKTOK_SHOP` como alvo
  de post/campanha — o usuário só descobre o erro depois de aprovar/disparar.

## What Changes

- **Callback blindado.** `callback` do controller (ou o início de `handleCallback`) passa a checar `code`/`state`
  ausentes **antes** de chamar `verifyState`/`exchangeCode`, redirecionando para `?tiktok=invalid_state` — nunca
  500. O `catch` de `handleCallback` loga a falha (classe do erro, nunca o `code` nem o `state`/token).
- **`state` de uso único.** `verifyState` passa a chamar `redisService.claimOnce(\`tiktok-oauth-state:${nonce}\`,
  ttlRestante)`; `false` (já usado) é tratado como `state` inválido. Especificado como "se existir um mecanismo de
  uso único" — `RedisService.claimOnce` já existe no repo (não é o `#25` citado pela issue original: aquela issue é
  sobre `trust proxy`, não sobre nonce; `claimOnce` é o mecanismo real, já usado por `affiliate-links`/`products`).
- **Refresh de token best-effort, com limitação documentada.** Quando `listEligibleProducts`/`generateProductLink`
  receberem falha de autenticação do TikTok Shop, o serviço tenta uma única renovação via o endpoint de token
  (mesmo host de `TOKEN_URL`, com `grant_type=refresh_token`) e regrava a credencial cifrada via `updateOwned`; se a
  renovação também falhar, devolve um erro claro pedindo para reconectar — nunca um retry silencioso infinito. A
  busca na documentação oficial do TikTok Shop Partner Center não confirmou de primeira mão o endpoint exato (só
  guias de terceiros); a tarefa exige validar contra a doc/sandbox oficial antes de produção — ver `design.md`.
- **Specs de `signState`/`verifyState`.** Cobrindo válido, adulterado (assinatura não bate), expirado, e reuso de
  nonce recusado.
- **400 para conexão TikTok Shop em post/campanha.** `SalesPostsService.create` e `CampaignsService.create`
  recusam com 400 qualquer `connectionId`/`connectionIds` cuja `platform` seja `TIKTOK_SHOP`.
- **Fora de escopo:** timeout de `fetch` (issue #59, aberta e não tratada nesta change — ver `design.md`);
  `harden-api-keys-and-pii-retention` (change já existente, não editada aqui); qualquer mecanismo de uso único novo
  além do `claimOnce` já existente; UI de reconexão no frontend; outros marketplaces/providers.

## Capabilities

### New Capabilities

- `tiktok-shop-integration`: callback do OAuth blindado contra entrada ausente/adulterada, `state` de uso único,
  refresh best-effort de token expirado, log de falha sem vazar segredo, e recusa de conexão `TIKTOK_SHOP` como alvo
  de post/campanha.

## Impact

- `packages/backend/src/modules/automation/tiktok-shop/tiktok-shop.controller.ts`,
  `tiktok-shop.service.ts` (novos `*.spec.ts`, nenhum existia).
- `packages/backend/src/modules/automation/sales-posts.service.ts` (`create`, guarda de plataforma) e
  `campaigns/campaigns.service.ts` (`create`, mesma guarda) — mesmos arquivos editados por
  `harden-automation-dispatch-claim-and-safety`; aplicar em sequência e reconciliar.
- Sem migração, sem env novo: `RedisService.claimOnce` já existe e já está injetável onde for preciso.
- Dependências externas citadas pela issue original — checadas nesta branch: `#59` ([backend] http: timeout em
  todas as chamadas externas) existe e está aberta, não bloqueia esta change (timeout de `fetch` fica fora de
  escopo, como já era); `harden-api-keys-and-pii-retention` existe como change já proposta, não precisa ser tocada
  aqui; o `#25` citado pela issue original é `fix-client-ip-trust-proxy` (trust proxy), não um mecanismo de nonce —
  o mecanismo de uso único real é `RedisService.claimOnce`, que já existe e é reaproveitado diretamente, sem
  dependência pendente.
