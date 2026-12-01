# Design system: como usar

Fonte única: `tokens.json` (cores claro/escuro, tipografia, espaço, raios, sombra, duração).
Regras e brand book: `docs/DESIGN_SYSTEM.md`. Skill: `.claude/skills/design-system-sil/SKILL.md`.

No código da interface, use as classes do Tailwind ligadas às variáveis de `src/app/globals.css`
(`bg-background`, `bg-card`, `text-muted-foreground`, `bg-primary`, `text-primary-text`, `rounded-card`,
`shadow-layer`). O `tokens.ts` serve só quando precisar do valor em JS (canvas, gráfico, e-mail):

```ts
import { getColor, getSpacing, getRadius } from "@/design-system/tokens";

getColor("primary", "dark"); // "#39ff14"
getSpacing("space-3"); // "24px"
getRadius("radius-card"); // "20px"
```

Token novo entra primeiro no `tokens.json`, depois no `globals.css`. Nada de cor ou espaço avulso no componente.
