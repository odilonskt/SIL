# QA do dashboard (revisão estática)

Revisão por leitura do código de `app/dashboard/**` e `components/dashboard/**`, seguindo o checklist de `.claude/agents/ui-auditor.md`.
Nada foi aberto no navegador. Dados de 2026-12-02; arquivo:linha conferidos nessa data.

## Achados

| # | Dimensão | Onde | Problema | Correção sugerida | Severidade |
|---|---|---|---|---|---|
| 1 | Erro/UX | `feedback-chart.tsx:50`, `automation-pipeline-diagram.tsx:72` | `catch` vazio: skeleton eterno ou nós sem número | `LoadError` com retry (como `stats-cards.tsx:98`) ou apagar o arquivo | média |
| 2 | Sombras/espaço | `stats-cards.tsx:113,124`, `feedback-chart.tsx:90`, `automation-pipeline-diagram.tsx:34,79` | `rounded-3xl`, `shadow-sm`, `hover:shadow-md` contra `CARD` sem sombra e `rounded-card` | migrar para `Card`/`CARD` | média |
| 3 | i18n | `stats-cards.tsx:28,51-85`, `feedback-chart.tsx`, `automation-pipeline-diagram.tsx:82-124` | texto pt-BR fixo e locale `"pt-BR"` fixo | `next-intl` e `useLocale` | média |
| 4 | A11y/motion | `feedback-chart.tsx:161` | tooltip só no hover, `cursor-pointer` sem ação, sem `motion-reduce` | mostrar o valor em texto | média |
| 5 | Tokens | `feedback-chart.tsx:136` | `text-red-600`/`text-green-600` literais | tokens semânticos | baixa |
| 6 | A11y | `real-time-stats.tsx:141`, `marketplace-breakdown.tsx:71,93`, `top-products.tsx:84`, `automation-summary.tsx:142` | 5 `LiveRegion` anunciam "carregado" ao mesmo tempo | uma região na página ou só erro (a confirmar com leitor de tela) | média |
| 7 | UX | `plan-card.tsx:66` | `plan.billingCycle` (enum cru) entra em `planPrice` | mapear por chave i18n (a confirmar) | média |
| 8 | Espaço | `page.tsx:32-53` | 24 px entre blocos; `card-styles.ts` diz 16 px | alinhar comentário ou ritmo | baixa |
| 9 | Hidratação | `page.tsx:23` | `new Date()` formatado em Client Component | `suppressHydrationWarning` ou efeito (a confirmar) | baixa |
| 10 | UX | `real-time-stats.tsx:101` | hover de "clicável" em card sem ação | linkar ou remover o hover | baixa |
| 11 | UX | `top-products.tsx:38` vs `:51` | skeleton 56 px, linha real 64 px: salto de layout | igualar alturas | baixa |
| 12 | UX | `automation-summary.tsx:143,96,155` | duas `LoadError` iguais podem aparecer juntas; número sem `toLocaleString` | unificar | baixa |

Confirmado por busca: `feedback-chart.tsx` e `automation-pipeline-diagram.tsx` não são importados em lugar nenhum; `stats-cards.tsx` só em `app/admin/page.tsx`.

## Não verificado (precisa de navegador)
Layout em 320/768/1280 px, alvo de toque de 44 px, contraste claro/escuro, foco visível em `automation-summary.tsx:107`, RTL, hidratação da data, duração das transições, leitor de tela, comportamento do refetch no `AnalyticsProvider`.
