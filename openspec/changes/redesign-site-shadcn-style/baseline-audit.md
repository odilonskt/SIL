# Linha de base visual e das regras (parcial)

Origem: `origin/main` (worktree `wt-redesign`), 2026-10-29. Varreduras por grep nos arquivos de `app/page.tsx`,
`components/home/`, `app/dashboard/page.tsx`, `components/dashboard/`, `components/layout/` (sem testes).

| Regra | Correspondências |
|---|---|
| Elementos `<XSection />` em `app/page.tsx` | 10 |
| Blocos na visão geral (`BlurFade` em `app/dashboard/page.tsx`) | 8 (RealTimeStats, carrossel, StatsCards, MarketplaceBreakdown, TopProducts, FeedbackChart, ActivityFeed, diagrama) + cabeçalho |
| `bg-gradient`, `from-/via-/to-` | 57 |
| classes de cor com número (`blue-500`) | 73 |
| `#hex` | 70 |
| `text-[` | 4 |
| `shadow-(md\|lg\|xl\|2xl)` | 10 |
| `backdrop-blur` | 5 |
| `rounded-full` | 17 |
| `hover:scale` / `active:scale` | 2 |
| `py-[` / `px-[` | 0 |
| `font-(bold\|extrabold\|black)` | 9 |
| Módulos distintos de `@/components/magicui/` na Landing | 4 (blur-fade, magic-card, marquee, animated-beam) |
| Módulos de `magicui/` na visão geral | 2 (blur-fade, animated-beam) |

## Não feito (ambiente)

- `a11y-audit.js` nas quatro condições e capturas de tela: exigem `next start`/`dev` servindo (o build de produção
  não sobe neste worktree) e login no `/dashboard` (sem backend nem usuário de teste aqui).
- Contagem de `main > section` no navegador: pelo código são 10 seções montadas.
