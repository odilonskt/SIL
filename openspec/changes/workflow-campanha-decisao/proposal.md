## Why

Todo o workflow de automação (regras, estados, histórico de execução, alertas, limites de plano) precisa de um
"dono" no modelo de dados. Decidir antes da primeira migration evita retrabalho: a escolha muda onde cada coluna e
cada tabela nova mora. Hoje `Campaign` é a única entidade de automação, com 1 canal, cadência fixa e sem registro
de execução (só `AuditLog` e `SalesPost.jobId`).

Issue: #121. Bloqueia as issues `workflow:` #122 a #137.

## What Changes

- Registra a decisão: **evoluir `Campaign`** para ser o workflow (opção A da issue), com colunas tipadas, pipeline
  fixo e tabela filha `CampaignRun`. Nenhum modelo `Workflow`/`WorkflowStep` novo.
- Registra as respostas às 6 perguntas ao dono (ver `design.md`).
- **Nenhuma mudança em código nem em `schema.prisma`.** Esta change é só decisão; cada migration passa pelo agente
  `migrations` nas issues derivadas.

## Capabilities

### New Capabilities

- `campaign-automation-workflow`: o que uma automação (`Campaign`) é e o que o modelo de dados dela precisa
  suportar na v1 (canais, gatilhos, link, conteúdo, histórico).

## Impact

- Sem impacto em runtime. Muda o escopo das issues derivadas: #122, #123, #124, #125, #126, #127, #128, #129, #131,
  #133, #135, #136, #137; relacionadas: #68, #69, #73, #99, #106, #112, #114.
