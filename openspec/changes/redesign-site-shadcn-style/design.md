# Design

## Context

Ver `proposal.md` (Why). Estado observado no código em 2026-10-28 (árvore da branch `ci/mcp-workflow`, que está 9
commits atrás de `origin/main`; as contagens de classes devem ser refeitas em `main` na tarefa 1.4):

- `components.json` declara shadcn (`new-york`, `neutral`, variáveis CSS, ícones `lucide`, `registries: {}`).
  `globals.css` tem tokens semânticos em `oklch`, `--radius: 0.75rem` e, em `main`, os tokens de respiro
  `--spacing-gutter/card/section` (utilitários `px-gutter`, `p-card`, `py-section`).
- `ui/button.tsx` usa `rounded-full`, `transition-all duration-300` e `active:scale-[0.97]`; `ui/card.tsx` usa
  `rounded-2xl`.
- `package.json` do frontend: `motion` ^13.3.0 (importado como `motion/react` em `Header/page.tsx`,
  `home/back-to-top-button.tsx`, `magicui/animated-beam.tsx`, `magicui/blur-fade.tsx`, `magicui/magic-card.tsx`,
  `ui/light-rays.tsx`), `tailwindcss-animate`, `clsx`, `tailwind-merge`, `class-variance-authority`, `recharts` 2.15.4,
  Radix só para accordion, aspect-ratio, avatar, checkbox, dialog, dropdown-menu, label, progress, select, separator,
  slot, tabs e tooltip. **Não** há `@radix-ui/react-switch`, `alert-dialog`, `sonner` (os pacotes `scroll-area`,
  `collapsible` e `popover` existem em `node_modules` só como dependência transitiva do `fumadocs-ui`).
- Uso de Magic UI hoje: `BlurFade` em 12 arquivos (9 da Landing, `app/dashboard/page.tsx`, `profile/activity-feed.tsx`),
  `MagicCard` em 4 seções da Landing, `Marquee` em Integrações e Depoimentos, `AnimatedBeam` em
  `home/integration-flow-diagram.tsx` e `dashboard/automation-pipeline-diagram.tsx`, `LightRays` no herói.
  `animated-theme-toggler` não tem importador (o alternador real é `home/theme-toggle-button.tsx`).
- `Marquee` é CSS puro (sem JavaScript), mas em `prefers-reduced-motion` só pára a animação: com `overflow-hidden` os
  itens fora da janela ficam inacessíveis. `BlurFade` renderiza `initial="hidden"` (`opacity: 0`, `blur(6px)`) também
  no HTML do servidor.
- Medição de peso: **nada foi medido** (não rodei `next build` nem `next analyze` nesta sessão; a leitura de
  `node_modules/next/dist/docs/` foi negada ao agente que escreveu esta revisão). As hipóteses abaixo são leitura de
  código e a primeira tarefa as confirma ou refuta.

## Goals / Non-Goals

**Goals:**
- Landing e visão geral do dashboard (com menu lateral e barra superior) bonitas, minimalistas e leves, primeiro.
- Depois, as demais áreas herdam tokens e componentes, sem estilo avulso.
- Regras de minimalismo e leveza verificáveis por varredura de código, por teste de componente e por auditoria no
  navegador, e não por gosto.
- Uma só fonte da logo, trocável por arquivo.

**Non-Goals:**
- Paleta nova, fontes do mockup, mudança de fluxo, dados novos, backend.
- Substituir `fumadocs-ui` na seção `/docs`: só alinhar os tokens `--color-fd-*` ao tema.

## Decisions

### 1. Atualizar esta change, não criar uma nova (registro da decisão pedida)
**Recomendação e escolha: ATUALIZAR `redesign-site-shadcn-style`** (skill `openspec-update-change`), acrescentando a
regra "minimalista + Magic UI pontual", reordenando as fases (Landing e dashboard primeiro) e ajustando as tarefas.
Porque gera menos retrabalho:

1. **Capabilities só existem aqui.** `site-visual-system` e `site-brand-identity` ainda não estão em
   `openspec/specs/`. Uma change nova que "substitui parcialmente" teria de declará-las de novo (ADDED duplicado, que
   colide no arquivamento) ou tratá-las como MODIFIED de algo que não existe. Atualizar evita os dois.
2. **0 de 30 tarefas feitas:** não há trabalho para reconciliar nem commit para preservar.
3. **A intenção não mudou, só ficou mais precisa.** O dono já tinha pedido linguagem shadcn neutra, muito espaço,
   tipografia clara e logo trocável; as decisões 1, 2 e 3 da versão anterior (estilizar pela base, CLI do shadcn,
   manter Inter) já coincidem com a direção (a) de hoje. O que entra é aditivo (duas capabilities novas e a ordem das
   fases), o que pela heurística do skill é "atualizar", não "recomeçar".
4. **As cinco issues #47 a #51 já apontam para esta pasta**; uma change nova deixaria cinco links velhos e exigiria
   issues novas. Com a atualização, só o texto das issues #49 e #50 muda de forma relevante (ver "Conflitos").

Custo aceito: `tasks.md` foi renumerado (de 7 para 12 grupos) e as issues citam números de tarefa antigos; a tabela de
correspondência abaixo torna a reescrita mecânica. Alternativa descartada: change nova "fase A" (Landing + dashboard)
mais a antiga reduzida às demais áreas: dois documentos editando as mesmas capabilities e as mesmas telas, com ordem
entre eles para manter à mão. Se o escopo "site inteiro" apertar, os grupos 8 a 11 podem virar changes próprias sem
invalidar as specs (o risco já estava registrado).

### 2. Minimalismo como regra com número
Cada regra vira uma varredura ou medição, para o revisor e o QA não discutirem gosto:

| Regra | Valor | Por quê |
|---|---|---|
| Seções na Landing | ≤ 7 (6 sem Preços): Hero, Recursos (`FeaturesSection`), Como funciona (`HowItWorksSection`), Integrações, Preços (opcional), FAQ, CTA final | Hoje são 10; `Benefits` repete `Features` e `GettingStarted` repete `HowItWorks`; `Stats` e `Testimonials` são fictícias (#130). Desmontar não exige texto novo. |
| Blocos na visão geral | ≤ 5, um `Card` cada | Hoje são 8, dois decorativos (carrossel e diagrama) e dois legados (`StatsCards`, `FeedbackChart`) |
| Tamanhos de texto | ≤ 6 `text-*` distintos na Landing, sem valor arbitrário, pesos 400/500/600 | Hierarquia pela escala, não por tela |
| Espaço entre seções | ≥ 96 px (≥ 768 px) e ≥ 64 px (abaixo), sem `border-t/b` | Usa `py-section` de `main`; espaço no lugar de linha |
| Cor | só tokens; sem gradiente, cor literal, `shadow` > `sm`, `backdrop-blur`, escala no hover | `CLAUDE.md` do frontend já exige tokens |
| Logos de integração | neutras (`text-muted-foreground`) | Cores de marca tiram o aspecto limpo e são `#hex` literais |
| Barra superior | título, busca, tema, notificações, conta | Hoje já é quase isso; fixa o teto |

Os tetos 7, 5 e 6 são julgamento de design, não medição: ficam em `spec.md` e mudam num lugar só se o dono reabrir
D4 ou D8 (decididas em 2026-10-28, seguindo a recomendação).

### 3. Magic UI só em detalhes pontuais
- **Fica**: `Marquee` (CSS puro, zero JavaScript, uma faixa de integrações) e `BlurFade` (uma vez por seção, abaixo
  da dobra, nunca no herói). **Sai da Landing e da visão geral**: `LightRays`, `MagicCard`, `AnimatedBeam`. Os arquivos
  permanecem em `magicui/` e `ui/`; remover o que ficar sem uso é da `clarify-design-system-boundary` (e
  `animated-theme-toggler` já está lá).
- **Alternativa estática obrigatória**: `BlurFade` passa a não esconder o conteúdo no servidor nem em movimento
  reduzido; `Marquee` em movimento reduzido vira linha que quebra, sem cópias visíveis. É também o que conserta o
  `h1` invisível no HTML inicial (item da #141).
- **Como entra um componente novo**: copiar o arquivo para `src/components/magicui/<nome>.tsx` (código no repositório,
  padrão shadcn), trocar cores por tokens, ramificar por `useMotionPreferences()` (`lib/motion.ts`), sem importar
  componentes de domínio. O registro do Magic UI não está em `components.json` (`registries: {}`); a CLI do shadcn pode
  tentar instalar pacotes e tocar `yarn.lock` (bloqueado por hook), então o caminho seguro é colar o código da
  documentação do componente e revisar. Candidatos permitidos sem pacote novo (só `motion`, `clsx`, `tailwind-merge`):
  `number-ticker`, `animated-shiny-text`, `border-beam`. Nenhum é obrigatório nesta change.
- Pontos de atenção: o `motion` pode ser reduzido com `LazyMotion` e `m` (`motion/react-m`), ou o efeito de entrada
  pode virar CSS puro com `tailwindcss-animate` (`animate-in fade-in`, já instalada). Qual caminho sai do número da
  tarefa 1.3, não da opinião.

### 4. Leveza: medir primeiro, cortar o que a medição apontar
Hipótese a confirmar (não é fato): o JavaScript do cliente da Landing é dominado por `motion` (via `BlurFade`,
`MagicCard`, `LightRays`) e pelas ilhas do cabeçalho; as seções são Server Components, então ícones de `react-icons/si`
(~30 em Integrações) e o texto não pesam no cliente. Se a medição disser outra coisa, o orçamento relativo (−15% na
Landing, dashboard sem aumento) continua valendo, e o corte muda de alvo. Teto absoluto de KB não é fixado antes da
linha de base; LCP, CLS e TBT usam os mesmos limites da #141 (2,5 s, 0,1, 200 ms). Técnicas candidatas, em ordem de custo:
remover `LightRays`, `MagicCard` e `backdrop-blur`; entrada em CSS; `recharts` via `next/dynamic` com esqueleto de
altura fixa; `LazyMotion`. A API de `next/dynamic` e de `next/font` na versão instalada (16.3.5) deve ser lida em
`node_modules/next/dist/docs/` antes de usar (`AGENTS.md`).

### 5. Ordem das fases com checkpoint
Linha de base → testes de guarda → base mínima (tokens + `ui/` núcleo: `button`, `card`, `badge`, `input`, `skeleton`,
`alert`, `accordion`, `separator`, `sidebar`, `dropdown-menu`, `tooltip`, `sheet`, `avatar`) → regras de Magic UI →
Landing → shell e visão geral → **checkpoint** (medição depois, amostra visual) → demais `ui/` → marca → autenticação
e módulos → conteúdo público e admin/staff → conferência final. O núcleo precisa vir antes porque a Landing e o shell o
consomem; `button` e `card` mudam o app inteiro de uma vez, por isso o checkpoint amostra telas fora da fatia.

### 6. Base da branch e pré-requisito de ambiente
Partir de `origin/main` (tem PR #218). Na árvore do dono há alterações não commitadas em `components/ui/*`,
`components/layout/*`, `components/home/*`, `app/globals.css` e `app/page.tsx` (e arquivos novos de
`add-route-error-boundaries`); o executor usa branch limpa a partir de `origin/main`, espera conflito de merge e o
registra no PR. O alvo é a mesma base que `rename-misplaced-frontend-components` e `split-large-frontend-components`
usam; ver "Conflitos com changes".

### 7. Estilizar pela base; CLI do shadcn com revisão (herdadas)
Ajustar tokens e `ui/` e depois só remover estilos avulsos nas telas. Componentes que faltam (`table`, `textarea`,
`pagination`, estado vazio) podem vir da CLI do shadcn com revisão de diff (nunca sobrescrever `sidebar.tsx`,
`form.tsx`, `button.tsx` sem comparar). `switch` exige `@radix-ui/react-switch`, que não está instalado: tarefa 8.3
para e pede ao dono `yarn add @radix-ui/react-switch`. Tipografia: manter Inter (decisão D1).

### 8. Logo (herdada)
`BrandLogo` como único ponto de uso, variantes `icon` e `horizontal`, troca de tema por CSS, `src/app/icon` e
`apple-icon`; o SVG enviado é conferido (sem `<script>`, `on*=`, `foreignObject`, ≤ 200 KB). Detalhes e verificação no
grupo 9. A direção minimalista não muda a logo, só pede que ela seja neutra e discreta no cabeçalho.

## Correspondência entre tarefas antigas e novas

Para reescrever as issues sem reler tudo (as issues citam os números antigos):

| Antigo | Novo | Observação |
|---|---|---|
| 1.1 (arquivar `refine`) | 1.1 | Trocada por "partir de `origin/main`" |
| 1.2 | 1.2 | Leitura dos docs do Next |
| 1.3 (linha de base visual) | 1.4 | Junto com a contagem das regras |
| 2.1, 2.2 | 3.1, 3.2 | Só o núcleo de `ui/`; testes antes (grupo 2) |
| 2.3, 2.4, 2.5 | 8.1 a 8.4 | Restante de `ui/` e componentes que faltam |
| 2.6, 2.7 | 8.5, 4.3 | `fumadocs`; documentação das regras |
| 2.8 | 7.3 | Amostra no checkpoint |
| 3.1 a 3.6 | 9.1 a 9.6 | Marca |
| 4.1 | 5.1 a 5.6 | Landing (enxuta, com número) |
| 4.2 | 10.1 | Login e Cadastro |
| 4.3 | 6.1 a 6.3 | Shell (menu lateral e barra superior) |
| 4.4 | 7.1, 7.2 | Checkpoint |
| 5.1 (`/dashboard`) | 6.4 a 6.6 | Visão geral sai da fase 5 |
| 5.1 (`/products`, `/affiliate-links`), 5.2, 5.3, 5.4 | 10.2 a 10.5 | Módulos autenticados |
| 6.1, 6.2 | 11.1, 11.2 | Conteúdo público e admin/staff |
| 7.1 a 7.3 | 12.1 a 12.4 | Verificação final (com conferência visual) |

## Conflitos com issues e changes (o dono decide; nenhuma issue foi editada, fechada ou comentada)

### Issues

| Issue | Veredito | O que reescrever ou fechar | O que segue válido |
|---|---|---|---|
| #116 tokens do design | **Fechar como substituída (ou reescrever curto)**: toda a tabela de cores, as 3 fontes, os raios 10 a 24 px e as sombras do herói contradizem a direção (a) | Escopo, "Tokens extraídos", critério "títulos em Space Grotesk, corpo em Manrope", e a dependência "decidir qual vale" (já decidida) | Medição de contraste e o critério de ≥ 4,5:1 e ≥ 3:1 com valores em `docs/FRONTEND_UI.md`; regra "token em vez de valor solto"; regra de `next/font` sem `<link>` (CSP, #39); token `--success` (útil e neutro); preservar espaçamento, anel de foco, movimento reduzido e RTL |
| #117 componentes compartilhados | **Reescrever**: sai o enquadramento "design → componente" e o eyebrow verde em caixa-alta | Dependência de #116; item "eyebrow + título (rótulo verde)"; tabela baseada no mockup | Inventário do que falta (`PageHeader` neutro, `Chip`/`ToggleGroup`, `Switch`, `EmptyState`/`ErrorState`, `StatCard`), critérios de foco, alvo de 44 px, `aria-*`, sem cor literal, 360 px e RTL; entra nos grupos 8 e 10 |
| #152 Landing conforme o design | **Reescrever como "Landing: Preços e rodapé reais"** (o visual passa a ser desta change, grupo 5) | Ordem das seções do mockup (cartão de 4 passos no herói, mapa, 8 recursos, depoimentos, 9 seções), "aplicar tokens e componentes do design", menu do cabeçalho do mockup, dependência de #116 | Seção de Preços só com dados de `GET /payments/plans` via #149 (ou fora, D5); rodapé real (#147); nada de número, depoimento, mapa ou logo de cliente sem dado real; hambúrguer acessível (`aria-expanded`, foco preso); textos nos 7 arquivos; um `h1`; `prefers-reduced-motion` na faixa |
| #153 Dashboard conforme o design | **Manter só como issue de conteúdo e dados; reescrever as referências visuais** | Dependência de #116 e a linguagem do mockup (cartão de conta, tokens verdes); a sobreposição com #50 e #49 | Reescrita de `/dashboard` com cartões de `GET /analytics/stats`, campanhas ativas e atividade; sem chamar `/analytics/dashboard` para usuário comum; menu por papel decidido pelo servidor; plano no cartão da conta; estados; coordenar a ordem com o grupo 6 (mesmos arquivos: `app/dashboard/page.tsx`, `app-sidebar.tsx`, `dashboard-shell.tsx`) |
| #47 fase 2 base visual | **Seguir válida, com ajuste**: dividir em "núcleo" (grupos 3 e 4) e "restante" (grupo 8); acrescentar as regras de minimalismo | "Ordem e dependências" (arquivar `refine` não é mais pré-requisito), link da spec para a branch `chore/organize-monorepo` (PR #6 já foi mergeado), números de tarefa | Critérios de tokens, `ui/` no padrão shadcn, componentes que faltam, contraste, escala documentada |
| #48 marca e logo | **Segue válida**, só renumerar (grupo 9) | Números de tarefa | Tudo; continua bloqueada pelo arquivo da logo |
| #49 Landing, autenticação e shell | **Reescrever e dividir**: Landing e shell viram a fase 1 com as regras de minimalismo; Login e Cadastro vão para o grupo 10 | Critério "herói enxuto" (ganha número: ≤ 7 seções, um efeito por viewport), "Depende da fase 2", tarefas 4.1 a 4.4 | `max-w-prose`, `aria-current`, logo recolhida, texto novo nos 7 arquivos, auditoria a 320, 390, 768 e 1440 px; adicionar 375 px |
| #50 fase 5 dashboard e módulos | **Reescrever**: `/dashboard` sai (grupo 6); o resto fica | Critério de `/dashboard` e a dependência da fase 4 | Produtos, links, campanhas, bots, relatórios, notificações, configurações, perfil, usuários, tabelas com rolagem própria |
| #51 fase 6 conteúdo público e verificação | **Segue válida, renumerar** e acrescentar as varreduras de minimalismo à verificação | Números de tarefa (grupos 11 e 12) | Blog, docs, ajuda, termos, privacidade, status, admin/staff, grupo de verificação |
| #130 números e depoimentos fictícios | **Válida, fazer antes ou junto**: esta change só desmonta `StatsSection` e `TestimonialsSection` da página | Nada | Apagar os componentes e as chaves nos 7 arquivos, corrigir o FAQ (R$49, suporte 24/7) |
| #141 desempenho da Landing | **Válida; dividir o trabalho**: a medição é uma só (tarefa 1.3) e o conserto do `h1` do herói e do `recharts` entra aqui | Item "h1 dentro de BlurFade" fica atendido por esta change | Medição, orçamento no CI (devops), lista de dependências sem uso para o dono |
| #148 demo interativa e A/B | **Conflita com o herói enxuto**: edita o mesmo `hero-section.tsx`; fazer depois (D12) | Combinar a ordem; a demo é uma ilha cliente única que respeita um efeito por viewport | Proposta de valor, rótulo "exemplo ilustrativo", acessibilidade |
| #149, #147, #150, #144 a #146 | **Seguem válidas** (Preços, rodapé, i18n e RTL, SEO) | Nada | Tudo; #149 define o componente de planos usado por D5 |
| #132, #134, #154 a #160, #120, #119 | **Mesma situação da #116/#152**: "conforme o design" do mockup (verde, Space Grotesk) | Referências à linguagem do mockup e à #116 | Conteúdo, fluxo, dados e critérios de acessibilidade de cada tela; decidir um a um |
| #98 componentes shadcn que faltam | **Válida**; coordenar com o grupo 8 | Nada | `alert-dialog`, `sonner`, `scroll-area`, `collapsible` exigem pacotes novos: dono instala |
| #118 verificação visual (Playwright) | **Válida**; é o instrumento natural da tarefa 12.4 | Nada | Screenshots de QA |

### Changes

| Change | Conflito | Resolução |
|---|---|---|
| `refine-frontend-layout-a11y` | Código mergeado em `main` (PR #218); a branch atual está atrás; falta a 7.3 e arquivar | Partir de `origin/main` (tarefa 1.1). Os tokens `--spacing-*` e o roteiro `a11y-audit.js` são reaproveitados. Recomendado ao dono: rodar a 7.3 e arquivar, sem bloquear esta change |
| `update-branding-favicon` | Diretório só com `.openspec.yaml` (sem proposta) | Já substituída por `site-brand-identity`; recomendado ao dono remover o diretório vazio |
| `rename-misplaced-frontend-components` | Move `components/Header/page.tsx` para `layout/app-header.tsx` (`AppHeader`) e apaga `Avata`, `AuthActions`, `HeardPage` | Sem arquivos em comum com os grupos 3 a 7. Os grupos 9 e 10 usam o caminho que existir (`@/components/Header/page` ou `@/components/layout/app-header`) |
| `split-large-frontend-components` | `register-form.tsx` e `products-list.tsx` mudam de estrutura | Sem arquivos em comum com os grupos 3 a 7. O grupo 10 (Cadastro e Produtos) vem depois da divisão desses dois arquivos, ou rebasear |
| `harden-frontend-headers-and-csp` | CSP com nonce por requisição (`script-src` sem `unsafe-inline`; `style-src 'unsafe-inline'` mantido) | `motion` aplica `style` em linha, coberto por `style-src 'unsafe-inline'`; nenhum `<script>` em linha novo; `next/font` é auto-hospedada. A CSP torna as páginas dinâmicas: refazer a medição de LCP/TTFB depois dela se entrar no meio |
| `add-route-error-boundaries` | `dashboard/loading.tsx` usa `DashboardShell`; `LoadingSkeleton` tem alturas fixas; `BoundaryScreen` usa `buttonVariants` | Herdam o visual. Alterar altura do cabeçalho ou preenchimento do `main` do shell exige ajustar `LoadingSkeleton` e `loading.test.tsx` na mesma tarefa. Incluir `/rota-inexistente` na conferência final |
| `clarify-design-system-boundary` | Remove `design-system/`, `animated-theme-toggler` e (pergunta 3) `daisyui` | Sem conflito; a poda de arquivos sem uso (`MagicCard`, `LightRays`, `AnimatedBeam` depois desta change) cabe lá |
| `add-account-iam`, `enforce-role-hierarchy-isolation`, demais | Mexem em backend ou auth; `account` pode tocar `components/auth/` | Sem conflito com os grupos 3 a 7; olhar o grupo 10 |

## Decisões do dono

Todas as decisões D1 a D15 estão **DECIDIDAS em 2026-10-28: o dono respondeu "yes" e seguiu a recomendação** de cada
linha. A coluna "Recomendação" é, portanto, a decisão vigente; a última coluna guarda o custo da alternativa
descartada, caso o dono reabra o tema.

| # | Decisão | Recomendação (decidida) | Alternativa descartada |
|---|---|---|---|
| D1 DECIDIDA 2026-10-28 (seguiu a recomendação) | Usar a fonte própria do mockup (Space Grotesk, Manrope, JetBrains Mono) ou manter Inter | **Manter Inter**: zero requisição nova, CSP e orçamento intactos, shadcn usa uma só família | 3 famílias via `next/font` somam peso, violam "uma só fonte web" (spec `site-light-performance`) e reabrem o orçamento |
| D2 DECIDIDA 2026-10-28 (seguiu a recomendação) | Paleta verde do mockup ou neutra | **Neutra** (decisão (a) já dada); fechar #116 como substituída | Voltar à #116 e refazer este design |
| D3 DECIDIDA 2026-10-28 (seguiu a recomendação) | Logo e nome ("Fluxo" do mockup ou "FeedBack Pro") | **Manter o nome**; trocar só a logo quando o arquivo vier (grupo 9, independente do resto) | Mudar o nome é outra change (textos, domínio, SEO) |
| D4 DECIDIDA 2026-10-28 (seguiu a recomendação) | Quantas seções na Landing | **6** (Hero, Recursos, Como funciona, Integrações, FAQ, CTA final); **7** se Preços entrar; teto em spec = 7 | Mais seções reduzem o espaço por seção; editar o teto no spec |
| D5 DECIDIDA 2026-10-28 (seguiu a recomendação) | Preços na Landing | **Entra só quando a #149 entregar o componente**, como resumo de 3 cartões de `GET /payments/plans` e link para a página de planos; antes disso, sai (6 seções). Nunca com valores do mockup (os reais são Grátis, Iniciante R$ 19,90, Profissional R$ 49,90, Agência, Enterprise) | Sem a #149 pronta, a Landing não promete preço |
| D6 DECIDIDA 2026-10-28 (seguiu a recomendação) | Depoimentos e números fictícios | **Remover** (#130); não trocar por outros inventados | Só voltam com pessoa real e dado real |
| D7 DECIDIDA 2026-10-28 (seguiu a recomendação) | Logos de integração coloridas ou neutras | **Neutras** (`text-muted-foreground`); remove ~30 `#hex` literais | Cores de marca ficam num único mapa e exigem editar o requisito de "só tokens" |
| D8 DECIDIDA 2026-10-28 (seguiu a recomendação) | Quais blocos ficam na visão geral (≤ 5) | **Cartões de número, distribuição por marketplace, top produtos, atividade recente** e, quando a #153 entregar, campanhas ativas; sai o carrossel, o diagrama com `AnimatedBeam`, os cartões legados e o gráfico de feedback | Outro conjunto muda o teto ou os itens do cenário |
| D9 DECIDIDA 2026-10-28 (seguiu a recomendação) | Tema padrão (`defaultTheme="system"` hoje; o mockup abre em escuro) | **Manter `system`** | Mudar é uma linha em `providers.tsx`, mas muda a primeira impressão para todos |
| D10 DECIDIDA 2026-10-28 (seguiu a recomendação) | Cadastro em 3 passos do mockup | **Não** (muda comportamento, fora de escopo) | Change própria |
| D11 DECIDIDA 2026-10-28 (seguiu a recomendação) | Mapa "Alcance global" e depoimentos do mockup | **Não**: afirma presença sem lastro (#152) | Só com dado real |
| D12 DECIDIDA 2026-10-28 (seguiu a recomendação) | Demonstração interativa no herói (#148) | **Depois** da fase 1; herói estático primeiro, a demo entra como ilha única | Antes dela, `hero-section.tsx` seria editado duas vezes |
| D13 DECIDIDA 2026-10-28 (seguiu a recomendação) | Quem leva o conserto do `h1` do herói (#141) e a medição | **Esta change**: conserta o herói e o `recharts`; #141 mantém o orçamento em CI | Duplicar a medição |
| D14 DECIDIDA 2026-10-28 (seguiu a recomendação) | Pacote `@radix-ui/react-switch` (e os da #98: `alert-dialog`, `sonner`, `scroll-area`, `collapsible`) | **Adiar** até uma tela precisar; o dono roda `yarn add` por conta própria | A tarefa 8.3 só entrega `switch` depois |
| D15 DECIDIDA 2026-10-28 (seguiu a recomendação) | Arquivar `refine-frontend-layout-a11y` e apagar `update-branding-favicon` | **Sim**, sem bloquear esta change | Mantém as duas ativas por mais tempo |

## Risks / Trade-offs

- [`ui/button` e `ui/card` mudam o app inteiro] → núcleo pequeno no grupo 3, checkpoint (grupo 7) amostra telas fora da
  fatia (`/products`, `/settings`, `/blog`) nos dois temas e em RTL; um commit por componente reverte um por vez.
- [Teto de seções (7) e de blocos (5) é julgamento de design] → vive só em `spec.md`; o teste de varredura lê os
  números de um lugar (constantes no topo do arquivo de teste).
- [A varredura por regex dá falso positivo (por exemplo `to-` em texto)] → lista de exceções justificadas em
  `final-audit.md`; o teste usa padrões de classe (`\bto-[a-z]`) e ignora comentários.
- [Orçamento de −15% pode não ser atingível] → a tarefa 1.3 mede antes; se a hipótese de `motion` estiver errada, o
  número é renegociado com base na medição, nunca no escuro.
- [Remover `LightRays`, `MagicCard` e `BlurFade` do herói muda a "personalidade" da Landing] → é a direção pedida; o
  dono avalia no checkpoint, e o `Marquee` mantém um movimento sutil.
- [Conflito de arquivos com changes e issues paralelas] → tabela acima; registrar no PR cada conflito e a resolução.
- [Copiar o visual do shadcn pode se confundir com copiar o site] → só tokens e proporções; sem textos, ilustrações,
  logo ou código do site deles. Componentes do Magic UI são de código aberto copiável pelo padrão shadcn; manter o
  cabeçalho de licença do arquivo se a documentação do componente trouxer um.

## Migration Plan

1. Branch limpa a partir de `origin/main`; medir (grupo 1) antes de tocar em código.
2. Um commit por componente ou por área; testes antes do código de cada grupo.
3. Após cada grupo: `yarn --cwd packages/frontend type-check`, `test`, `lint:check` e a auditoria dos arquivos do
   grupo; no checkpoint, medição depois e amostra visual.
4. Reversão: reverter o commit do grupo; não há dados, API nem migração.

## Open Questions

- O arquivo da logo traz versão para fundo escuro, ou o símbolo é de uma cor só (`currentColor`)? Define uma ou duas
  imagens no grupo 9; não muda specs nem tarefas.
- `next analyze` funciona no ambiente Windows do dono (a skill `next-bundle-optimizer` o supõe na versão 16.3.5)? Não
  verificado aqui; a tarefa 1.3 tem plano alternativo (tabela de rotas do `next build`).
