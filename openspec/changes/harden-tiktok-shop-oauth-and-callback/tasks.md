Issue: #73. Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); do WSL use
`cmd.exe /c "cd /d <caminho> && yarn ..."`. Em cada grupo a ordem é: spec que reproduz a falha e **falha**, depois a
correção. Nenhuma credencial real em teste ou log. Todos os grupos são do agente `backend`. Validar o endpoint de
refresh do grupo 3 contra o Partner Center/sandbox oficial do TikTok Shop antes de habilitar em produção (ver
`design.md` D2) — não existe doc de primeira mão confirmada neste sandbox.

## 1. Callback blindado contra entrada ausente (backend)

- [ ] 1.1 Criar `tiktok-shop.service.spec.ts` (não existe nenhum spec no diretório hoje): `handleCallback`/`callback`
  com `state` ausente, `code` ausente, e os dois ausentes — todos redirecionam para `?tiktok=invalid_state`, nunca
  lançam. Verificar com `yarn --cwd packages/backend test --testPathPattern=tiktok-shop` e confirmar que o cenário
  de `state` ausente **falha** (hoje lança `TypeError` antes do `try/catch`)
- [ ] 1.2 Em `tiktok-shop.service.ts`, `handleCallback` (ou no controller, antes de chamar o service): checar
  `!code || !state` primeiro e devolver o redirect `invalid_state` sem chamar `verifyState`/`exchangeCode`.
  Verificar com `yarn --cwd packages/backend test --testPathPattern=tiktok-shop &&
  yarn --cwd packages/backend type-check`

## 2. signState/verifyState e uso único do nonce (backend)

- [ ] 2.1 Em `tiktok-shop.service.spec.ts`, cenários: `state` válido devolve o `userId`; adulterado devolve
  inválido; expirado devolve inválido; reuso do mesmo `nonce` dentro do prazo devolve inválido na segunda vez
  (mockar `RedisService.claimOnce`); Redis falhando no `claimOnce` não derruba o callback (mock rejeitando/lançando,
  igual ao comportamento documentado de `claimOnce`). Verificar com
  `yarn --cwd packages/backend test --testPathPattern=tiktok-shop` e confirmar que o cenário de reuso **falha**
  (hoje não há checagem de uso único)
- [ ] 2.2 Injetar `RedisService` em `TikTokShopService`. Em `verifyState`, depois de validar assinatura e prazo,
  chamar `await this.redis.claimOnce(\`tiktok-oauth-state:${decoded.nonce}\`, Math.max(1, Math.ceil((decoded.exp -
  Date.now()) / 1000)))`; se devolver `false`, tratar como inválido. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=tiktok-shop && yarn --cwd packages/backend type-check`

## 3. Log de falha e refresh de token (backend)

- [ ] 3.1 Em `tiktok-shop.service.spec.ts`: o `catch` de `handleCallback` loga a falha, e nenhuma linha logada
  contém um `code`/token de teste (`jest.spyOn(logger, 'error')` ou equivalente, assert de ausência da string do
  token); `listEligibleProducts`/`generateProductLink` com resposta de autenticação expirada tentam uma renovação
  (mock de `fetch` para o endpoint de refresh) e repetem a chamada original com sucesso; renovação que também falha
  devolve erro claro de "reconectar" sem novo retry. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=tiktok-shop` e confirmar que **falham** (hoje não loga nada e
  não existe lógica de refresh)
- [ ] 3.2 Em `tiktok-shop.service.ts`: acrescentar `this.logger.warn`/`error` no `catch` de `handleCallback` (classe
  do erro, nunca `code`/`tokens`). Implementar uma renovação de token: em `listEligibleProducts`/
  `generateProductLink`, se a resposta indicar autenticação expirada, chamar um método novo (`refreshAccessToken`)
  que faz uma única chamada ao endpoint de refresh (documentado em `design.md` D2, marcado como não confirmado
  oficialmente) e regrava a credencial com `updateOwned`; repetir a chamada original uma vez; se o refresh falhar,
  lançar um erro claro pedindo para reconectar. Verificar com
  `yarn --cwd packages/backend test --testPathPattern=tiktok-shop && yarn --cwd packages/backend type-check`

## 4. Recusar TikTok Shop como alvo de post/campanha (backend)

- [ ] 4.1 Em `sales-posts.service.spec.ts` e `campaigns.service.spec.ts`, cenários: `create` com conexão
  `TIKTOK_SHOP` devolve 400 (`BadRequestException`) e não cria nada. Verificar com
  `yarn --cwd packages/backend test --testPathPattern="sales-posts.service|campaigns.service"` e confirmar que
  **falham**
- [ ] 4.2 Em `sales-posts.service.ts` (`create`) e `campaigns.service.ts` (`create`), depois de resolver as conexões
  envolvidas, lançar `BadRequestException` se alguma tiver `platform: 'TIKTOK_SHOP'`. **Nota:** mesmos métodos
  editados por `harden-automation-dispatch-claim-and-safety` (cadência, limites de DTO) — reconciliar se aplicada
  antes. Verificar com `yarn --cwd packages/backend test --testPathPattern="sales-posts.service|campaigns.service"
  && yarn --cwd packages/backend type-check`

## 5. Fechamento (backend)

- [ ] 5.1 Suíte inteira, tipos e lint sem `--fix`. Verificar com
  `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check &&
  yarn --cwd packages/backend lint:check`
- [ ] 5.2 Conferir que não há migração nem env novo nesta change. Verificar com
  `git diff --stat -- packages/backend/prisma packages/backend/src/config` sem saída
- [ ] 5.3 Prova em ambiente local com Redis real: dois callbacks com o mesmo `state` — só o primeiro conecta;
  callback sem `code`/`state` redireciona sem erro no log do servidor. Validar a chamada de refresh contra o
  sandbox oficial do TikTok Shop Partner Center (não simulado) antes de habilitar em produção. Verificar com os
  logs anexados ao PR (credenciais ofuscadas)

## Workflow follow-up

`qa` testa o fluxo completo de conexão TikTok Shop num ambiente de homologação com credenciais de sandbox reais
(incluindo o refresh, que não pôde ser validado contra a API oficial neste sandbox); `devops` não tem ação (sem env,
migração ou compose novos); revisitar os `fetch` desta integração quando a issue `#59` (timeout) for aplicada;
arquivar só depois da revisão (`openspec archive`, não pelo `spec-writer`).
