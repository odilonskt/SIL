Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz). Jest sempre com `--maxWorkers=2` (a máquina trava com o
padrão). Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção.
Depende do PR #448 (`lockUserPublishing`); se ele não tiver entrado, a tarefa 2.1 traz o helper.

## Open Questions (dono decide antes da implementação)

- `FAILED` consome cota? Proposta: sim, porque a publicação foi tentada e não contar abriria um laço de reenvio
  grátis. Alternativa: não contar, para não cobrar falha do canal.
- A trava dos links de afiliado é própria (`affiliate-link:<userId>`) para não serializar geração de link com
  publicação. Ok?

## 1. Contagem certa (backend)

- [ ] 1.1 Em `shared/plan-access/plan-access.service.spec.ts`, cobrir os cenários de "A cota de publicações conta só o que foi publicado ou está para publicar" (o `where` do `salesPost.count` tem `status: { notIn: ['DRAFT', 'CANCELED'] }`). Verificar com `yarn --cwd packages/backend jest --maxWorkers=2 plan-access.service` **falhando** contra o código atual
- [ ] 1.2 Trocar o filtro de `assertCanPublish` para `status: { notIn: [...] }` com a lista acima num `const` exportado (por exclusão: status novo conta por padrão). Verificar com o mesmo comando passando

## 2. Trava → contagem → criação (backend)

- [ ] 2.1 Se o #448 não estiver na `develop`: trazer `lockUserPublishing` para `automation/publish-guard.service.ts` e usá-lo no composer. Verificar com `yarn --cwd packages/backend jest --maxWorkers=2 composer publish-guard`
- [ ] 2.2 `SalesPostsService.create`: mover `assertCanPublish(userId, tx)` para dentro da transação, depois de `lockUserPublishing` e antes da criação. Spec com a ordem das chamadas (`invocationCallOrder`) e a recusa sem `salesPost.create` nem `dispatchQueue.enqueue`. Verificar com `yarn --cwd packages/backend jest --maxWorkers=2 sales-posts.service` falhando antes e passando depois
- [ ] 2.3 `SalesPostsService.approve`: a transição DRAFT → SCHEDULED roda numa transação com `lockUserPublishing` + `assertCanPublish(userId, tx)`. Mesmo tipo de spec. Verificar com o comando da 2.2
- [ ] 2.4 `CampaignsService.runOnce`: `assertCanPublish` sai de `assertRunnable` para uma transação com `lockUserPublishing` em volta do `salesPost.create`, depois do `selectBestOffer` (a execução pulada da #125 retorna antes e não consome), sem mudar o slot de idempotência (P2002 → `deduped`) nem o ramo `SEMI_AUTOMATIC` (`DRAFT` não consome). `requestRunOnce` mantém a checagem rápida para o usuário ver o 403 na hora. Verificar com `yarn --cwd packages/backend jest --maxWorkers=2 campaigns`
- [ ] 2.5 Teste de concorrência contra Postgres real (padrão dos `*.realdb.qa.spec.ts`): 3 `create` em paralelo com 1 vaga criam exatamente 1 post. Verificar com o spec rodando contra o banco de desenvolvimento (pular com `describe.skip` sem `DATABASE_URL`, como os outros `realdb`)

## 3. Links de afiliado (backend)

- [ ] 3.1 `assertCanGenerateAffiliateLink(userId, db = this.prisma)` aceita o cliente da transação, como `assertCanPublish`. Verificar com `yarn --cwd packages/backend jest --maxWorkers=2 plan-access.service`
- [ ] 3.2 `AffiliateLinksService.create`: manter a pré-checagem antes do provedor; depois da chamada de rede, transação com `pg_advisory_xact_lock` em `affiliate-link:<userId>` + recontagem + `affiliateLink.create`. Spec: no limite, o provedor não é chamado; recusa na recontagem não grava link. Verificar com `yarn --cwd packages/backend jest --maxWorkers=2 affiliate-links`

## 4. Fechamento

- [ ] 4.1 `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check` e as suítes de `plan-access`, `automation`, `campaigns`, `composer` e `affiliate-links` com `--maxWorkers=2`. Verificar com tudo verde
- [ ] 4.2 `grep -rn "subscription.findUnique\|plan.findUnique" packages/backend/src/modules/{automation,campaigns,affiliate-links,composer} --include=*.ts --exclude=*.spec.ts` sem resultado. Verificar com a saída vazia
- [ ] 4.3 PR com `Closes #63`, citando a ordem de merge com o #448 e a #125
