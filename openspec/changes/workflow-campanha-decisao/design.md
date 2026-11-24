## Context

`Campaign` (`schema.prisma`) tem 1 canal (`connectionId`), 1 template, cadência fixa `intervalMinutes`, filtros fixos
(`minPrice`, `maxPrice`, `minDiscountPercent`, `minRating`), `approvalMode` (AUTOMATIC/SEMI_AUTOMATIC/MANUAL) e
`status`. Só `ACTIVE` e `PAUSED` são gravados; `FAILED` e `COMPLETED` existem no enum e no frontend, mas nenhum
código os produz. A execução vai de `CampaignQueueService.upsertRepeatable` a `CampaignRunProcessor.process` e a
`CampaignsService.runOnce`, que seleciona o produto, reaproveita o link, renderiza o template, cria `SalesPost` e
publica na hora. Analytics por campanha e a UI de `/automations` já dependem de `Campaign` e `SalesPost.campaignId`.
`Product` não guarda URL nem histórico de preço.

## Decisions

### D1. Opção A: evoluir `Campaign`, com colunas tipadas

Pipeline fixo: gatilho -> seleção -> link -> conteúdo -> aprovação -> publicação -> registro. Colunas tipadas novas
(estado, janela de horário etc.) e tabela filha `CampaignRun`. Migrations só aditivas (expand).

- **Por quê:** reaproveita scheduler, `SalesPost.campaignId`, analytics, wizard e specs. Não há caso real que exija
  ações livres.
- **Descartado B (`Workflow` + `WorkflowStep` + `WorkflowRun`):** reescreve scheduler, analytics e UI, exige migrar
  campanhas existentes e vira motor genérico com mais superfície de abuso.
- **Descartado C (regras em JSON validado por Zod):** perde índice e consulta por regra; a validação passaria a
  viver só no código.
- **Revisitar B** só se surgir caso real que o pipeline fixo não cubra.

### D2. Respostas às perguntas ao dono

| # | Pergunta | Decisão |
|---|----------|---------|
| 1 | Mais de um canal por workflow | **Sim**, via tabela `CampaignChannel`, com cadência por canal (#68). `Campaign.connectionId` segue até a migração dos dados (expand/contract). |
| 2 | Gatilhos além de "a cada N minutos" | "Produto aprovado" e "meta de cliques" são viáveis (a atribuição de clique está na #106). **"Queda de preço" fica fora da v1**: exige fonte oficial de preço e não se sabe se cada `MarketplaceProvider` retorna `ProductData.price`. Registrar a limitação. |
| 3 | Geração de link dentro do workflow | **Exigir link já gerado pelo usuário na v1.** Não adicionar `Product.url` agora. |
| 4 | Texto por IA como etapa | Escopo da #99. Esta decisão só garante que o modelo tenha onde guardar a estratégia de conteúdo (hoje só `templateId`). Não duplicar a #99. |
| 5 | Retenção do histórico de execuções | **90 dias**, com limpeza periódica de `CampaignRun`. |
| 6 | Nome na UI | **"Automação"**. O modelo e a API seguem `Campaign`. |

### D3. Fronteira desta change

Só decisão. Nenhuma implementação e nenhuma mudança em `schema.prisma`: todas passam pelo agente `migrations`, que
revisa o primeiro diff antes de qualquer dev construir em cima.

## Risks / Trade-offs

- O nome `Campaign` fica estreito para o que a UI chama de "Automação". Aceito: renomear o modelo custaria mais que
  o ganho.
- O pipeline é rígido: não há ações livres. Aceito até aparecer caso real.
- Vários canais por automação (D2.1) aumentam o que os limites de plano (#131) precisam contar.

## Migration Plan

Nada a migrar nesta change. As issues derivadas (#122 em diante) criam as colunas e tabelas em migrations aditivas.

## Open Questions

- Falta o dono responder as perguntas 1 a 6 na própria issue #121 (ou aceitar as recomendações). Este documento
  parte das recomendações da issue.
