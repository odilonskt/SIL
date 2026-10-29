# Proposal

## Why

O site funciona, mas é pesado de olhar e de carregar, e o visual é inconsistente. O pedido do dono (2026-10-28) é deixar a
Landing e o dashboard mais bonitos, minimalistas, limpos e leves, misturando shadcn com Magic UI, e depois levar o mesmo
resultado ao site inteiro. Quem sente: visitante da Landing (primeira impressão e LCP) e usuário logado (visão geral
carregada de blocos).

Levantamento no código (árvore atual da branch `ci/mcp-workflow`, 2026-10-28; remedir em `main` na tarefa 1.4):

- **Landing com 10 seções** (`app/page.tsx`: Hero, Benefits, Stats, CTA, Features, GettingStarted, Testimonials,
  HowItWorks, Integrations, FAQ), duas delas com conteúdo fictício (Stats e Testimonials, tratadas na #130) e três que
  repetem assunto (Benefits e Features; GettingStarted e HowItWorks).
- **Efeitos em excesso**: o herói empilha `LightRays` (raios com `Math.random`), quatro `BlurFade` em cascata e título com
  gradiente de texto; `MagicCard` está em 4 seções; `BlurFade` aparece em 12 arquivos e o `h1` do herói fica dentro de um
  `BlurFade` que renderiza com `opacity: 0` (a #141 aponta o efeito no LCP). Ícones com gradiente colorido
  (`from-blue-500 to-cyan-500`) e cores literais (`bg-blue-500/10`) contrariam a regra de tokens do
  `packages/frontend/CLAUDE.md`.
- **Visão geral do dashboard com 8 blocos** (`app/dashboard/page.tsx`: números em tempo real, carrossel de marketplaces,
  cartões legados, distribuição, top produtos, gráfico de feedback, atividade e um diagrama com `AnimatedBeam`), todos
  em cascata de `BlurFade`; `real-time-stats.tsx` usa `border-red-200 bg-red-50` no erro.
- **Sistema de base pílula**: `ui/button.tsx` usa `rounded-full`, `transition-all duration-300` e `active:scale-[0.97]`;
  `ui/card.tsx` usa `rounded-2xl`; o cabeçalho tem `text-[13px]` e `backdrop-blur-xl`; a barra lateral usa a marca em
  círculo (`JellyfishIcon`).
- **Bibliotecas**: `motion` ^13.3.0 já está instalada (importada como `motion/react` em 6 arquivos); `components.json`
  é shadcn `new-york`, `neutral`, sem registro Magic UI; `recharts` 2.15.4 entra no dashboard sem divisão de código.
- **Premissa corrigida**: a change `refine-frontend-layout-a11y` já foi mergeada (PR #218, commit `bcc9b73`) e o código
  dela (tokens `--spacing-gutter/card/section`, `docs/FRONTEND_UI.md`, `packages/frontend/scripts/a11y-audit.js`, menu
  móvel, `aria-current`) está em `origin/main`, mas a branch `ci/mcp-workflow` está 9 commits atrás e não os tem. A
  change segue ativa em `main` só porque falta a tarefa 7.3 (type-check, testes e lint); não é preciso arquivá-la para
  começar, basta partir de `origin/main`.

## What Changes

Esta é a revisão da change `redesign-site-shadcn-style` (ainda com 0 de 30 tarefas), não uma change nova (justificativa
em `design.md`, decisão 1). A direção continua shadcn neutro, e entram a regra de minimalismo, o uso pontual de Magic UI
e o orçamento de leveza.

- **Direção visual (decidida pelo dono)**: shadcn neutro como base, minimalista, muito espaço, leve. Magic UI só em
  detalhes pontuais, nunca como o corpo da tela. O mockup do artefato (paleta verde, Space Grotesk/Manrope/JetBrains
  Mono, texto de 10 a 13 px, das issues #116, #152, #153) NÃO é a direção.
- **Regras de minimalismo testáveis** (capability nova `site-minimalist-design`): Landing com no máximo 7 seções (6 sem
  Preços); visão geral com no máximo 5 blocos; escala tipográfica sem valores soltos; espaço mínimo entre seções sem
  divisores; só tokens semânticos, sem gradiente decorativo, sem cor literal, sem sombra acima de `shadow-sm`; logos de
  integração em tom neutro; menu lateral e barra superior enxutos.
- **Magic UI pontual** (mesma capability): no máximo 2 componentes distintos na Landing (previstos `Marquee` e
  `BlurFade`) e 1 na visão geral; um efeito contínuo por viewport; todo efeito com alternativa estática em
  `prefers-reduced-motion`; componente novo entra copiado em `src/components/magicui/` pelo padrão shadcn, sem
  dependência nova. `LightRays`, `MagicCard` e `AnimatedBeam` saem da Landing e da visão geral (os arquivos ficam; a
  poda de arquivos sem uso é da `clarify-design-system-boundary`).
- **Leveza** (capability nova `site-light-performance`): medir primeiro (`baseline-perf.md`), depois cortar pelo menos
  15% do JavaScript da primeira carga da Landing, não engordar o dashboard, LCP < 2,5 s, CLS < 0,1, TBT < 200 ms, título do
  herói visível no HTML do servidor, `recharts` adiado com espaço reservado, uma só fonte web.
- **Ordem das fases reordenada**: linha de base e testes de guarda; base visual mínima (tokens e `ui/` núcleo); regras de
  Magic UI; **Landing**; **shell do dashboard (menu lateral e barra superior) e visão geral**; checkpoint com medição;
  só então os demais componentes `ui/`, a marca (bloqueada pelo arquivo da logo), autenticação e módulos, conteúdo
  público e admin/staff, e a conferência final em claro, escuro, árabe e 375 px.
- **Mantido da versão anterior**: capability `site-visual-system` (com um requisito novo de controles sem pílula e
  sem escala) e `site-brand-identity` sem alteração; fonte Inter; estilizar pela base em vez de tela a tela; sem
  copiar marca, textos ou código do site shadcn.
- **Fora de escopo**: paleta ou fontes do mockup; Cadastro em 3 passos; mapa "Alcance global"; depoimentos e números
  inventados; conteúdo e dados novos da visão geral (cartões de campanhas e atividade com dados reais são #153 e #138);
  seção de Preços e rodapé reais (#149 e #147); paridade de i18n dos cinco idiomas (#150); remover `daisyui` e código
  sem uso (`clarify-design-system-boundary`); qualquer mudança de backend, API, banco ou rota.

## Capabilities

### New Capabilities
- `site-visual-system`: linguagem visual única do site (tokens, tipografia, raio, bordas, estados de interação,
  legibilidade, estados de carregamento/vazio/erro e controles sem pílula) aplicada pelos componentes `ui/` e por todas as áreas.
- `site-brand-identity`: a marca (logo) vem de um único ponto de uso, funciona nos dois temas, tem nome acessível e
  alimenta favicon e `metadata`.
- `site-minimalist-design`: minimalismo da Landing, da visão geral e do shell (seções e blocos, escala, espaço, tokens,
  Magic UI pontual com alternativa estática, claro/escuro, RTL e 375 px).
- `site-light-performance`: orçamento de JavaScript, Core Web Vitals da Landing, efeitos adiados, sem salto de layout e
  medição antes e depois.

### Modified Capabilities
<!-- Nenhuma. `frontend-accessible-motion` não muda: seus requisitos de teclado, contraste e movimento reduzido
     continuam valendo e são reaproveitados por referência. -->

## Impact

- **Frontend** (`packages/frontend`): `src/app/globals.css`, `src/app/page.tsx`, `src/app/dashboard/page.tsx`,
  `src/components/ui/*` (núcleo primeiro), `src/components/magicui/{blur-fade,marquee}.tsx`, `components/home/*`,
  `components/layout/{dashboard-shell,app-sidebar,section-sidebar}.tsx`, `components/dashboard/*`, depois `components/auth/`,
  páginas em `src/app/**`, `docs/FRONTEND_UI.md`; teste novo de varredura de código ao lado de
  `src/app/boundaries-source.test.ts`.
- **Interação com `add-route-error-boundaries`** (implementada, 15 de 17): `dashboard/loading.tsx` usa o próprio
  `DashboardShell`, então herda a mudança; `BoundaryScreen`, `error.tsx` e os `loading.tsx` só consomem `Button`,
  `Skeleton` e tokens. Alturas e preenchimento do shell mudam só junto com o esqueleto (`LoadingSkeleton`) para não
  haver salto de layout.
- **i18n:** a Landing enxuta desmonta seções (não escreve texto novo); qualquer texto novo entra nos 7 arquivos de
  `messages/`.
- **Dependências:** nenhuma. `motion` e as demais já estão em `package.json`. `yarn.lock` é bloqueado para agentes: se
  um componente exigir pacote novo (por exemplo `@radix-ui/react-switch` para o `switch` do shadcn, que não está
  declarado), o dono roda `yarn add` por conta própria.
- **Backend, API e banco:** nenhum impacto.
- **Riscos:** `ui/button` e `ui/card` mudam o app inteiro de uma vez (mitigado pela amostra do checkpoint); conflito de
  arquivos com `rename-misplaced-frontend-components`, `split-large-frontend-components`, #130, #141, #148, #153;
  detalhes e decisões do dono em `design.md`.
- **Pendência de entrada:** o arquivo da nova logo (grupo de marca) continua bloqueado até existir em
  `packages/frontend/public/logos/`.
