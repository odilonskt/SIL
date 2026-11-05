## Why

O usuário não consegue saber qual canal (Telegram, Discord etc.) gera cliques, nem comparar períodos. Hoje
`AffiliateLinkClick` (`packages/backend/prisma/schema.prisma`) guarda só `ip`, `userAgent` e `createdAt`, e não sabe de
qual `SalesPost` o clique veio. Além disso, a tabela de preços não mostra quais plataformas cada plano habilita.

## Premissas

- A decisão "cobrar por canal" vs "mostrar desempenho por canal" ficou ABERTA. Esta change cobre as duas coisas em
  fases separadas: Fase 1 (análises) primeiro, entregável sozinha; Fase 2 (planos por canal) depois.
- Esta change executa SÓ o front-end. O back-end (atribuição de origem do clique + migration, endpoints de série,
  público e correlações, plataforma por plano em `PlanAccessService`/`listPlans`) é pré-requisito, descrito como
  contrato de API em `design.md` e entregue por uma issue `[backend]` separada.
- Nenhuma API oficial entrega dados demográficos de quem clica: não prometemos idade, gênero ou localização.
- "Mensal" = últimos 30 dias (premissa; ver perguntas abertas).

## What Changes

- Frontend: página de análises com filtro de período (7 dias / mensal), gráfico por canal, público agregado
  (dispositivo e navegador) e correlações que mostram a amostra `n`; abaixo do mínimo mostram "dados insuficientes".
- Frontend: textos nos 7 idiomas (pt primeiro), só tokens de cor, acessível, estado vazio real.
- Frontend (Fase 2): linha de canais por plano na tabela de preços, vinda de `enabledPlatforms` da API.
- Fora de escopo: todo o back-end e migrations; dados demográficos; IP ou perfil individual; preço, nome de plano e
  copy comercial; ler/monitorar grupos de WhatsApp ou scraping; alterar `plans-expose-feature-flags`.

## Capabilities

### New Capabilities
- `channel-analytics-ui`: a página de análises por canal e como ela trata vazio e amostra insuficiente.

### Modified Capabilities
- `plan-catalog`: a tabela de preços exibe as plataformas por plano. Essa capability é criada por
  `plans-expose-feature-flags` e ainda não está em `openspec/specs/`; por isso o delta aqui é `ADDED`, e a Fase 2
  só começa depois que essa change for arquivada.

## Impact

- `packages/frontend/src/app/analytics/` (nova rota), `components/pricing/pricing-matrix.tsx` (+ test),
  `packages/frontend/messages/{ar,en,es,ja,ko,pt,zh}.json`.
- Conflito: `plans-expose-feature-flags` (em andamento) também edita `pricing-matrix.tsx` e `messages/*.json`.
- Dependência: issue `[backend]` com o contrato de `design.md`. Sem migrations nem env novas nesta change.
- Gráfico: reutilizar o que o frontend já usa; não adicionar biblioteca nova sem pedir.
