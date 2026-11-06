## Context

O callback do TikTok Shop é público (`@Public()`) por necessidade (o navegador chega vindo de outro site, sem o
cookie de sessão) — qualquer correção aqui precisa continuar aceitando tráfego anônimo sem travar numa exceção não
tratada, e sem abrir uma segunda forma de abuso (ex.: um "uso único" que falha fechado e deixa o usuário sem
conseguir reconectar).

## Decisões

### D1. Mecanismo de nonce de uso único: `RedisService.claimOnce`, já existente

`grep -rn claimOnce packages/backend/src` confirma que o mecanismo já existe: `RedisService.claimOnce(key,
ttlSeconds)` (`shared/redis/redis.service.ts:21-28`), implementado como `SET key 1 EX ttl NX`, já usado por
`affiliate-links.service.ts` (dedupe de clique) e `products.service.ts`. A issue original cita "o `claimOnce` do
#25" — conferido: a issue `#25` nesta branch é `fix-client-ip-trust-proxy` (trust proxy / `X-Forwarded-For`), não
tem relação com nonce ou dedupe; a citação na issue original está errada (provavelmente um engano de numeração da
auditoria). O mecanismo real a reaproveitar é `RedisService.claimOnce`, que já existe e não depende de nenhuma
issue/change pendente.

**Decisão: usar `claimOnce` com a chave `tiktok-oauth-state:<nonce>`** (o `nonce` já embutido no payload assinado de
`signState`), com `ttlSeconds` igual ao tempo restante até `exp` (nunca menos que 1s). Mesma observação de
`claimOnce` já documentada no código: falha aberta (`catch { return true }`) — com Redis fora, a proteção de reuso
degrada para o comportamento de hoje (sem proteção), nunca bloqueia um login legítimo por causa do Redis estar fora.
Isso é uma degradação aceitável (mesma característica já aceita para o dedupe de clique), não uma regressão: hoje
não há proteção nenhuma.

### D2. Refresh de token: endpoint não confirmado de primeira mão — limitação documentada

Uma busca pela documentação oficial do TikTok Shop Partner Center para o endpoint de refresh não encontrou
confirmação de primeira mão (a doc é uma SPA, como o comentário em `getAuthorizeUrl` já registra). Guias de
terceiros (não oficiais) apontam consistentemente para `POST https://auth.tiktok-shops.com/api/v2/token/refresh`
com `app_key`, `app_secret`, `refresh_token` e `grant_type=refresh_token` — mesma base (`auth.tiktok-shops.com`) já
usada por `TOKEN_URL` nesta integração. **Decisão: implementar contra esse endpoint, mas tratá-lo como não
verificado** — a tarefa correspondente exige validar contra o Partner Center/sandbox oficial antes de produção
(mesmo aviso que já existe no código para `getAuthorizeUrl`), e o método SHALL devolver um erro claro pedindo para
reconectar se a chamada de refresh falhar, em vez de inventar um contrato silencioso que mascare o problema. Nunca
se tenta mais de uma renovação por chamada (sem loop de retry que possa mascarar um endpoint errado como "lento").

### D3. Dependências externas citadas pela issue original

- **`#59` (timeout de `fetch` em todas as chamadas externas).** Existe, está aberta, não foi aplicada nesta branch.
  Fora de escopo desta change (como a issue original já previa) — os `fetch` do TikTok Shop continuam sem timeout
  explícito; se `#59` for aplicada depois, os `fetch` daqui (`exchangeCode`, `listEligibleProducts`,
  `generateProductLink`, e a chamada de refresh nova) devem ser revisitados.
- **`harden-api-keys-and-pii-retention`.** Existe como change já proposta em `openspec/changes/`; não editada por
  esta change (escopo diferente: chaves de API e retenção de dado pessoal, não OAuth do TikTok Shop).
- **`#25`.** Ver D1 — a citação original está incorreta; `claimOnce` já existe e é usado diretamente, sem nenhuma
  dependência pendente de fato.

## Riscos

- D1: proteção de reuso de `state` degrada (não bloqueia) se o Redis estiver fora — aceito, documentado.
- D2: o endpoint de refresh não tem confirmação oficial de primeira mão — se o Partner Center usar um contrato
  diferente, a chamada de refresh falha e o usuário recebe o erro de "reconectar", nunca um 500 nem uma renovação
  silenciosa incorreta; a tarefa de implementação deve validar contra o sandbox oficial antes do merge.
- Merge com `harden-automation-dispatch-claim-and-safety` nos mesmos `create` de `sales-posts.service.ts`/
  `campaigns.service.ts` (guarda de plataforma `TIKTOK_SHOP` nova, ao lado do claim/cadência/limites daquela change)
  — aplicar em sequência e reconciliar.
