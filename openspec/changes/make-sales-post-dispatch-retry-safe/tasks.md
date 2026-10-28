Issue: #58. Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Em cada grupo a ordem é: spec que reproduz a falha e **falha**, depois a correção. Fixtures sintéticas: nenhuma credencial real em teste ou log. Todos os grupos são do agente `backend`.

## 1. Contrato dos publishers (backend)

- [x] 1.1 Em `automation/publishers/social-publisher.interface.ts` acrescentar `retryable?: boolean` a `SocialPublishResult`, e criar `publishers/publisher-errors.ts` com o helper de classificação (`429` e `>= 500` retryable) e as mensagens fixas (rede, credencial inválida, resposta inválida). Verificar com `yarn --cwd packages/backend type-check`
- [x] 1.2 Criar um `*.publisher.spec.ts` para cada um dos 11 publishers com I/O (`telegram`, `discord`, `whatsapp`, `x`, `instagram`, `line`, `notion`, `postiz`, `vk`, `wechat`, `weibo`), com `fetch` mockado (`jest.spyOn(global, 'fetch')`): rede rejeitada, credencial `"nao-e-json"`, resposta não-JSON, `429`/`503` (retryable) e `401` (não retryable). Verificar com `yarn --cwd packages/backend test --testPathPattern=publishers` e **confirmar que os specs dos 9 publishers sem `try/catch` FALHAM** (registrar quais no PR)
- [x] 1.3 Corrigir os 11 publishers: `JSON.parse`, `fetch` e leitura de resposta dentro de `try/catch`, devolvendo `{ success: false, errorMessage }` fixo e `retryable` pelo helper; sem repassar corpo de resposta nem `error.message` de terceiros em mensagens novas; sem tocar em `saas-feed` e `tiktok-shop`. Verificar com `yarn --cwd packages/backend test --testPathPattern=publishers && yarn --cwd packages/backend type-check`

## 2. Dispatch seguro para retry (backend)

- [x] 2.1 Em `sales-posts.service.spec.ts` reescrever o bloco `dispatch (idempotência)` e acrescentar os cenários de `sales-post-publishing` e `sales-post-lifecycle`: canal que lança com outro já `SENT` (ambos gravados), retry só do alvo pendente, falha permanente sem throw, recuperação, tentativas esgotadas (`isLastAttempt`), conexão desativada. Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-posts.service` e **confirmar que falha** contra o código atual
- [x] 2.2 Criar o spec do `SalesPostDispatchProcessor` (`queue/sales-post-dispatch.processor.spec.ts`): `attemptsMade = 2` com `opts.attempts = 3` chama `dispatch(..., true)`, `attemptsMade = 0` chama com `false`, e o erro de `dispatch` propaga. Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-post-dispatch.processor` falhando
- [x] 2.3 Criar `RetryableDispatchError` (em `automation/`) e reescrever `SalesPostsService.dispatch(salesPostId, correlationId, isLastAttempt = false)`: filtro de alvos `status: 'SCHEDULED'`, `try/catch` por alvo (`decrypt` ou `publish` que lança = `FAILED` permanente), gravação de todos os resultados num `$transaction` escopado por `salesPostId`, alvo transitório mantido `SCHEDULED` (ou `FAILED` se `isLastAttempt`), status do post só atualizado quando não há alvo pendente (mantendo `assertValidSalesPostTransition`), e `throw new RetryableDispatchError(...)` depois de gravar se houve falha transitória. Verificar com `yarn --cwd packages/backend test --testPathPattern=sales-posts.service`
- [x] 2.4 Em `queue/sales-post-dispatch.processor.ts` calcular `isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1)` e repassar a `dispatch`. Verificar com `yarn --cwd packages/backend test --testPathPattern="sales-post-dispatch|sales-posts.service" && yarn --cwd packages/backend type-check`

## 3. runOnce retoma post deduped (backend)

- [x] 3.1 Em `campaigns/campaigns.service.spec.ts` acrescentar os cenários do requisito: `P2002` com post `SCHEDULED` publica com a mensagem existente e fecha `SENT`/`FAILED`; post `SENT`/`FAILED` segue `deduped` sem `resolve`; post de outro usuário relança o erro; `decrypt` que lança deixa post e alvo `FAILED` com auditoria `AUTOMATION_FAILED`; `SEMI_AUTOMATIC` nunca publica. Manter o teste existente de `deduped` com `SENT`. Verificar com `yarn --cwd packages/backend test --testPathPattern=campaigns.service` e **confirmar que o cenário `SCHEDULED` e o de `decrypt` FALHAM**
- [x] 3.2 Em `campaigns.service.ts` (`runOnce`): trocar o `findUnique` por `findFirst` com `{ campaignId: id, jobId, userId }`; extrair o trecho de publicar e fechar status (`:253-286`) para um método privado reutilizado pelo caminho normal e pelo `deduped` `SCHEDULED`; proteger `decrypt` e `publish` com `try/catch` (erro = resultado `{ success: false }`). Verificar com `yarn --cwd packages/backend test --testPathPattern=campaigns.service && yarn --cwd packages/backend type-check`

## 4. Fechamento (backend)

- [x] 4.1 Rodar a suíte inteira, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [x] 4.2 Conferir que nada fora do escopo mudou: sem alteração em `schema.prisma`, `env.schema.ts` ou migrações. Verificar com `git diff --stat -- packages/backend/prisma packages/backend/src/config` sem saída
- [x] 4.3 Prova em ambiente local com Redis e Postgres (`docs/DEVELOPMENT.md`): post com dois canais, um apontando para um host que recusa conexão; o job tenta 3 vezes, o canal bom fica `SENT` uma única vez e o ruim termina `FAILED`. Verificar com os logs do worker e `GET /automation/posts/:id` anexados ao PR (credenciais ofuscadas)
  - Evidência: QA rodou `test/sales-post-retry.e2e-spec.ts` com Redis 7 e Postgres 16 reais: SCHEDULED→SENT/FAILED, `attemptsMade`=3 de 3, ~16 s.

## Workflow follow-up

`qa` repete 4.3 e testa o `runOnce` com retry de job; `devops` não tem ação (sem env, compose ou CI novos); abrir/vincular as issues próprias de timeout de HTTP e de recuperação de posts órfãos; reconciliar com `block-ssrf-in-channel-integrations` se ela for aplicada antes; arquivar a change só depois da revisão (`openspec archive`).
