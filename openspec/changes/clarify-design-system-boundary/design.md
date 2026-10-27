# Design

## Decisões

1. **Uma fonte de tokens: `globals.css`.** O shadcn (`components.json`: `cssVariables: true`) e todo `ui/` leem as
   variáveis CSS de `:root` e `.dark`; o Tailwind 4 as expõe com `@theme inline`. Um `tokens.ts` paralelo exigiria
   `style={{}}` e `useTheme` para ler cores, perderia o tema por classe e já está dessincronizado (verde-limão vs
   neutro). Alternativa descartada: gerar `globals.css` a partir de `tokens.json`; custaria um passo de build para um
   arquivo que ninguém lê hoje.
2. **Apagar `design-system/` em vez de arquivar.** Está no Git; `docs/archive/` não é lugar para código TSX. As
   menções em `docs/archive/RUN_PROJECT.md` e `docs/archive/tasks-2026-10/plan.md` ficam como registro histórico.
3. **Fronteira por direção de dependência**, que é verificável com `grep`:
   `components/<domínio>` pode importar `ui/` e `magicui/`; `ui/` e `magicui/` não importam nenhuma outra pasta de
   componentes (hoje já é verdade; só `@/lib/*` aparece neles). Não se cria camada nova (por exemplo `components/base`).
4. **`ui/` continua sendo código do shadcn mantido no repositório**, com `ui/README.md` como convenções locais.
   Não se reescreve nem se reordena aqui.

## Perguntas abertas (precisam de decisão do dono)

1. **A paleta verde-limão (`#aaff1b`, fundo `#f2eaea`) do `tokens.json` é a marca pretendida?** Hoje a interface é
   neutra. Se for a marca futura, ela migra para `:root`/`.dark` de `globals.css` (e a `site-brand-identity` da
   `redesign-site-shadcn-style` decide a logo); se não for, é descartada com a pasta. Recomendação: descartar, porque
   a `redesign-site-shadcn-style` pede explicitamente linguagem neutra no estilo do shadcn.
2. **Apagar os primitivos shadcn sem importador** (`aspect-ratio`, `button-group`, `command`, `chart`)? São
   recriáveis com `npx shadcn add` mas custam leitura. `chart.tsx` é grande e a dependência `recharts` já é usada
   direto por `dashboard/marketplace-breakdown.tsx`. Recomendação: manter por ora, para não competir com a
   `redesign-site-shadcn-style`, que ajusta `ui/`; reavaliar quando ela terminar.
3. **Remover o plugin `daisyui` (`@plugin "daisyui"` em `globals.css` e a dependência)?** Depois de
   `rename-misplaced-frontend-components` nenhum componente usa as classes dele. Risco: o daisyUI 5 injeta estilos base
   na raiz; tirá-lo pode mudar cor de fundo, `color-scheme` ou barras de rolagem. Recomendação: sim, com comparação
   visual dos dois temas em `/`, `/login`, `/dashboard` e `/products` antes e depois. As tarefas do grupo 4 só
   rodam se a resposta for "sim".

## Riscos

- Alguém recria tokens paralelos: mitigado por escrever a regra em `packages/frontend/CLAUDE.md` e pela verificação
  de `grep` da spec.
- Conflito com `globals.css` e `package.json` locais do dono: só a pergunta 3 mexe neles.
