# automation (sales posts, campaigns)

## Máquina de estados de um post de venda

`SalesPost.status` e `SalesPostTarget.status` reusam o mesmo enum `SalesPostStatus` (`schema.prisma`). As transições permitidas vivem num único lugar: `src/modules/automation/sales-post-transitions.ts` (`assertValidSalesPostTransition`). Nenhum service deve atribuir `status` diretamente sem passar por essa validação quando a escrita representa uma transição (não se aplica à criação inicial).

```mermaid
stateDiagram-v2
    [*] --> DRAFT: criação (campanha SEMI_AUTOMATIC)
    [*] --> SCHEDULED: criação (manual, ou campanha AUTOMATIC)
    DRAFT --> SCHEDULED: approve()
    DRAFT --> CANCELED: reject()
    SCHEDULED --> SENT: dispatch() bem-sucedido
    SCHEDULED --> FAILED: dispatch() com falha
    FAILED --> SENT: retry do BullMQ corrige o alvo pendente
    FAILED --> FAILED: retry do BullMQ ainda falha
    SENT --> [*]
    CANCELED --> [*]
```

### Tabela de transições

| De | Para | Quem dispara | Onde |
|---|---|---|---|
| (criação) | `DRAFT` | `CampaignsService.runOnce()`, modo `SEMI_AUTOMATIC` | `campaigns.service.ts` |
| (criação) | `SCHEDULED` | `SalesPostsService.create()` (manual) ou `runOnce()` modo `AUTOMATIC` | `sales-posts.service.ts`, `campaigns.service.ts` |
| `DRAFT` | `SCHEDULED` | `SalesPostsService.approve()` | `sales-posts.service.ts` |
| `DRAFT` | `CANCELED` | `SalesPostsService.reject()` | `sales-posts.service.ts` |
| `SCHEDULED` | `SENT` / `FAILED` | `SalesPostsService.dispatch()` (via fila), ou `runOnce()` modo `AUTOMATIC` | `sales-posts.service.ts`, `campaigns.service.ts` |
| `FAILED` | `SENT` / `FAILED` | retry automático do BullMQ (`attempts: 3`) chamando `dispatch()` de novo | `sales-posts.service.ts` |

**`SENT` e `CANCELED` são terminais.** `FAILED` não é: o disparo é idempotente (só reprocessa alvos que ainda não foram `SENT`), e o BullMQ reexecuta o job em caso de erro — por isso um post que falhou pode se recuperar para `SENT` num retry sem que ninguém reenvie manualmente.

Qualquer outra transição (ex.: `DRAFT → SENT` direto, ou sair de `SENT`/`CANCELED`) é rejeitada com `InvalidSalesPostTransitionError`.

### Testes que cobrem isto

- `sales-post-transitions.spec.ts` — todas as transições válidas e inválidas da tabela, isoladas da camada de persistência.
- `sales-posts.service.spec.ts` — `approve`/`reject` respeitando a máquina de estados; `dispatch()` recuperando de `FAILED` para `SENT` num retry; `dispatch()` rejeitando e não gravando quando o cálculo resultaria numa transição inválida a partir de um estado terminal.
- `campaigns.service.spec.ts` — `runOnce()` em modo `AUTOMATIC` marcando `SENT` no sucesso e `FAILED` na falha, sem reenvio automático dentro da mesma chamada.
