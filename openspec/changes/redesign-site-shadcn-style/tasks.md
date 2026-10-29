# Tasks

Executor: `frontend` em todos os grupos. Comandos a partir da raiz do repositório, com Node pelo PowerShell (ver
`CLAUDE.md`; `yarn.lock` é bloqueado para agentes e `npx` não funciona aqui). Auditoria em navegador:
`docs/FRONTEND_UI.md` (existe em `origin/main`), sempre em `http://localhost:3000`, nas quatro condições **claro,
escuro, árabe (`cookie-set NEXT_LOCALE ar --domain=localhost`) e 375 px**. Testes antes do código que cobrem. Decisões
D1 a D15 do `design.md`: decididas pelo dono em 2026-10-28 (seguiu a recomendação de cada uma); registrar na descrição do PR
que se seguiu essas decisões. Se algum
componente exigir pacote que não está em `packages/frontend/package.json`, parar, registrar nome e versão em
`design.md` e pedir ao dono `yarn add <pacote>` com `!`; não editar `package.json` nem `yarn.lock`.

## 1. Pré-requisitos e linha de base (frontend)

- [ ] 1.1 Criar branch limpa a partir de `origin/main` e conferir a base: `docs/FRONTEND_UI.md`, `packages/frontend/scripts/a11y-audit.js` existem e `globals.css` tem `--spacing-gutter`. Registrar conflitos esperados com as alterações locais do dono. Verificar com `git ls-files docs/FRONTEND_UI.md packages/frontend/scripts/a11y-audit.js` (2 linhas) e `git log --oneline -1 -- packages/frontend/scripts/a11y-audit.js`
- [ ] 1.2 Ler em `packages/frontend/node_modules/next/dist/docs/` (ou `node_modules/next/dist/docs/` na raiz) as páginas de lazy loading (`next/dynamic`), `next/font` e `next analyze` da versão instalada (16.3.5), conforme `packages/frontend/AGENTS.md`; anotar as premissas confirmadas no topo de `baseline-perf.md`. Verificar com o arquivo existindo e citando os caminhos lidos
- [ ] 1.3 Medir a linha de base de peso e salvar em `openspec/changes/redesign-site-shadcn-style/baseline-perf.md`: `next build` + `next start` de produção; JavaScript da primeira carga (gzip) de `/` e `/dashboard`; as cinco maiores contribuições de JavaScript do cliente (usar a skill `next-bundle-optimizer`, modo auditoria: `next analyze --output --snapshot baseline-before`); Lighthouse mobile em `/` com LCP, CLS e TBT (mediana de 3 execuções); `curl -s http://localhost:3000/` mostrando o `h1` do herói e o `style` dos ancestrais. Se a #141 já registrou os números, copiar com a fonte. Se `next analyze` não rodar, registrar o motivo e usar a tabela de rotas do `next build`. Verificar com `baseline-perf.md` contendo valores numéricos, a versão do Next e o comando de reprodução
- [ ] 1.4 Registrar a linha de base visual e das regras em `openspec/changes/redesign-site-shadcn-style/baseline-audit.md`: `a11y-audit.js` em `/` e `/dashboard` nas quatro condições; contagem de seções em `main > section`, blocos da visão geral, correspondências das varreduras proibidas (gradiente, cor literal, `text-[`, `shadow-(md|lg|xl|2xl)`, `backdrop-blur`, `rounded-full`) e importações de `@/components/magicui/` em `app/page.tsx`, `components/home/`, `app/dashboard/page.tsx`, `components/dashboard/`, `components/layout/`; capturas de `/`, `/dashboard`, `/products`, `/settings` e `/blog` nos dois temas. Verificar com o arquivo existindo e um número por regra

## 2. Testes de guarda e de componente (frontend)

- [ ] 2.1 Escrever `packages/frontend/src/app/minimal-ui-source.test.ts` (mesma técnica de `boundaries-source.test.ts`: lê os arquivos, ignora comentários, tetos como constantes no topo). Arquivos da Landing: `app/page.tsx` e `components/home/*.tsx` sem testes; da visão geral e do shell: `app/dashboard/page.tsx`, os componentes que ela monta e `components/layout/{dashboard-shell,app-sidebar,section-sidebar}.tsx`. Verifica: no máximo 7 elementos `<XSection />` em `app/page.tsx`; `StatsSection` e `TestimonialsSection` não montados; no máximo 2 módulos distintos de `@/components/magicui/` na Landing e 1 na visão geral; sem `bg-gradient`, `\bfrom-[a-z]`, `\bvia-[a-z]`, `\bto-[a-z]`, classes de cor com número (`blue-500`), `#[0-9a-fA-F]{3,8}\b`, `shadow-(md|lg|xl|2xl)`, `backdrop-blur`, `hover:scale`, `active:scale`, `text-\[`, `py-\[`, `px-\[`, `font-(bold|extrabold|black)`; sem `border-t`/`border-b` em `<section`; no máximo 6 tamanhos `text-*` distintos na Landing; `hero-section.tsx` sem `magicui` e sem `LightRays`. Verificar com `yarn --cwd packages/frontend test minimal-ui-source` (falha antes das mudanças, é o critério de pronto dos grupos 5 e 6)
- [ ] 2.2 Escrever os testes de `BlurFade` e `Marquee` ao lado dos componentes: com `matchMedia("(prefers-reduced-motion: reduce)")` verdadeiro o conteúdo do `BlurFade` não tem `opacity: 0` nem `filter: blur` em `style`; `BlurFade` com `inView={false}` não renderiza o filho com `opacity: 0` no primeiro quadro; `Marquee` renderiza as cópias com `aria-hidden` e com a classe que as oculta em movimento reduzido, e a primeira cópia quebra linha (`motion-reduce:flex-wrap`). Verificar com `yarn --cwd packages/frontend test magicui` (falha antes do grupo 4)
- [ ] 2.3 Escrever o teste de `buttonVariants` (todas as variantes e tamanhos): sem `rounded-full`, `active:scale` nem `transition-all`; `pointer-coarse:h-11` mantido; testes de `card`, `badge` e `skeleton` para o raio e a borda novos. Verificar com `yarn --cwd packages/frontend test ui/` (falha antes do grupo 3)

## 3. Base visual mínima: tokens e `ui/` núcleo (frontend)

- [ ] 3.1 Em `globals.css`, ajustar `--radius` (raio moderado), escala de texto (corpo 16 px, auxiliar 14 px), entrelinha e `text-balance` nos títulos, mantendo `--spacing-*`, `--ring`, `--muted-foreground` e a regra de `prefers-reduced-motion`; não mudar a paleta neutra nem a fonte Inter (D1, D2). Verificar com `yarn --cwd packages/frontend type-check` e a auditoria de `/login` medindo contraste ≥ 4,5:1 (texto) e ≥ 3:1 (foco) nos dois temas
- [ ] 3.2 Atualizar `button` (raio médio no lugar de `rounded-full`, sem `active:scale`, `transition-colors` curta), `card` (raio e borda de 1 px, sem sombra além de `shadow-sm`), `badge` (pílula permitida), `input`, `skeleton`, `alert`. Verificar com `yarn --cwd packages/frontend test ui/` (2.3 passa) e `yarn --cwd packages/frontend type-check`
- [ ] 3.3 Atualizar `accordion`, `separator`, `sidebar` (sem alterar `aria-current` nem o teste do `AppSidebar`), `dropdown-menu`, `tooltip`, `sheet`, `avatar` ao mesmo padrão, um commit por componente. Verificar com `yarn --cwd packages/frontend test` e abrindo cada um em `/dashboard` e na Landing nos dois temas e em RTL, sem sobreposição nem corte

## 4. Magic UI pontual: ajustes e regra (frontend)

- [ ] 4.1 Ajustar `magicui/blur-fade.tsx`: sem esconder o conteúdo no HTML do servidor, conteúdo imediato em movimento reduzido (via `useMotionPreferences()`), sem filtro quando reduzido. Verificar com `yarn --cwd packages/frontend test magicui` (2.2 passa para `BlurFade`)
- [ ] 4.2 Ajustar `magicui/marquee.tsx`: em movimento reduzido, itens uma vez, quebra de linha, cópias ocultas, sem `overflow-hidden` que esconda item; manter `.marquee-fade` fora desse modo; revisar a regra de `prefers-reduced-motion` de `globals.css`. Verificar com `yarn --cwd packages/frontend test magicui` e, no navegador com movimento reduzido emulado, `document.getAnimations().filter(a => a.effect.getTiming().iterations === Infinity).length` igual a 0 em `/`
- [ ] 4.3 Documentar em `docs/FRONTEND_UI.md` a seção "Minimalismo e Magic UI": os tetos (seções, blocos, escala, espaço), a lista de uso pontual (`Marquee`, `BlurFade`), o que sai (`LightRays`, `MagicCard`, `AnimatedBeam`), a regra de alternativa estática e o procedimento de cópia para `src/components/magicui/` (sem CLI que instale pacote; revisar o diff). Verificar que a seção descreve os valores do `spec.md` de `site-minimalist-design` e cita `useMotionPreferences()`

## 5. Landing (frontend)

- [ ] 5.1 Enxugar `app/page.tsx` para Hero, `FeaturesSection`, `HowItWorksSection`, `IntegrationsSection`, `FaqSection` e `CtaSection` (nesta ordem; Preços entra só conforme D5), desmontando `BenefitsSection`, `StatsSection`, `GettingStartedSection` e `TestimonialsSection`; apagar arquivos e chaves nos 7 `messages/` é da #130 (registrar no PR). Verificar com `yarn --cwd packages/frontend test minimal-ui-source` (contagem e seções fictícias) e `yarn --cwd packages/frontend test messages`
- [ ] 5.2 Herói: remover `LightRays`, gradiente do título e os `BlurFade` da cascata (título e descrição estáticos no HTML do servidor); seta do botão espelhada em RTL (`rtl:-scale-x-100`), `text-xs` do rodapé do herói para `text-sm`; botão sem sombra pesada. Verificar com `curl -s http://localhost:3000/` mostrando o `h1` sem `opacity:0` nos ancestrais e com `yarn --cwd packages/frontend test minimal-ui-source`
- [ ] 5.3 Recursos, Como funciona e CTA: `Card` simples no lugar de `MagicCard`, ícones monocromáticos sem gradiente nem cor literal, `py-section`, `p-card`, títulos pela escala (`text-balance`, `tracking-tight`), sem `border-t`/`border-b` entre seções, um `BlurFade` por seção (abaixo da dobra, sem cascata). Verificar com `yarn --cwd packages/frontend test minimal-ui-source`
- [ ] 5.4 Integrações: logos em `text-muted-foreground` (hover `text-foreground`) sem o mapa de `#hex`, faixa com `Marquee` (único efeito contínuo da página), alternativa estática da 4.2; avaliar `next/image` onde a origem for controlada (`/logos/partners/*.svg`). Verificar com a varredura de `#hex` zerada e, a 1440 px e 375 px, nenhum outro efeito contínuo visível junto da faixa
- [ ] 5.5 Cabeçalho e rodapé públicos: `text-[13px]` para `text-sm`, remover `backdrop-blur`, manter menu móvel (`aria-expanded`, foco preso e devolvido), rodapé enxuto sem alterar links (os links inexistentes são da #147). Verificar com `yarn --cwd packages/frontend test mobile-nav` e a auditoria de `/` nas quatro condições
- [ ] 5.6 Texto: nenhum texto novo previsto; se surgir, entra nos 7 `messages/` com as mesmas chaves e `src/i18n/messages.test.ts` passa; conferir `/` em árabe (RTL) sem chave ausente nova. Verificar com `yarn --cwd packages/frontend test messages`

## 6. Shell do dashboard e visão geral (frontend)

- [ ] 6.1 Escrever/ajustar os testes antes: `app-sidebar.test.tsx` (item ativo `aria-current="page"`, único destacado, `nav` nomeada), `dashboard-shell.test.tsx` (barra com título, busca, tema, notificações, conta; sem `backdrop-blur`), e a contagem de blocos de `/dashboard` na varredura da 2.1. Verificar com `yarn --cwd packages/frontend test layout` (falha onde o código ainda não mudou)
- [ ] 6.2 `AppSidebar`: item ativo por `sidebar-accent`, sem cor por item, marca sem círculo `rounded-full` de forma que a troca por `BrandLogo` (grupo 9) seja uma linha, cartão da conta sem caixa pesada; não mexer na lista de itens (menu por papel e plano são da #153). Verificar com `yarn --cwd packages/frontend test app-sidebar` e a auditoria de `/dashboard` com a barra aberta e recolhida
- [ ] 6.3 `DashboardShell`: barra superior enxuta, espaçamento por `px-gutter`, busca como segunda linha abaixo de `lg` mantida, mesma altura do esqueleto; se alterar altura do cabeçalho ou preenchimento do `main`, ajustar na mesma tarefa `LoadingSkeleton` e `dashboard/loading.test.tsx` (change `add-route-error-boundaries`). Verificar com `yarn --cwd packages/frontend test layout dashboard/loading` e CLS < 0,1 entre esqueleto e página no navegador
- [ ] 6.4 Visão geral: reduzir a ≤ 5 blocos conforme D8 (sai `MarketplaceCarousel`, `AutomationPipelineDiagram`, `StatsCards` legado e `FeedbackChart`; os dois últimos já são alvo da #153, coordenar para não editar `app/dashboard/page.tsx` duas vezes), sem `BlurFade` em bloco de dados, um `Card` por bloco; manter os blocos e os dados que sobrarem sem mudar chamadas de API. Verificar com `yarn --cwd packages/frontend test minimal-ui-source` e `/dashboard` com usuário comum sem chamada a `/analytics/dashboard` (aba Network)
- [ ] 6.5 Estados e tokens: erro de `RealTimeStats` com `Alert` destrutivo no lugar de `border-red-200 bg-red-50`; vazio e carregando com `Skeleton` de altura fixa em cada bloco. Verificar com testes de `real-time-stats` (erro, carregando) e a varredura de cor literal zerada
- [ ] 6.6 Adiar o gráfico: carregar `recharts` (`marketplace-breakdown` e o que sobrar de gráfico) por importação dinâmica, com esqueleto na altura final, conforme a API lida na 1.2. Verificar com `next analyze` (ou tabela de rotas) mostrando `recharts` fora do JavaScript inicial de `/dashboard` e CLS < 0,1

## 7. Checkpoint da fase 1: medição depois e conferência (frontend)

- [ ] 7.1 Repetir a medição da 1.3 com o mesmo método e comparar em `openspec/changes/redesign-site-shadcn-style/final-audit.md` (tabela antes e depois: KB de JavaScript, LCP, CLS, TBT, seções, blocos, correspondências proibidas) para `/` e `/dashboard`; Landing ≥ 15% menor, dashboard sem aumento. Verificar com a tabela preenchida; se uma meta não for atingida, registrar valor e motivo e parar para o dono decidir
- [ ] 7.2 Rodar `a11y-audit.js` em `/` e `/dashboard` nas quatro condições (claro, escuro, `ar`, 375 px) mais toque (`--mobile`); verificar `overflow.horizontalScroll` falso e `axe.violations` vazio, e rolar a Landing a 1440 px e 375 px confirmando um só efeito contínuo por viewport e `getAnimations` sem animação infinita com movimento reduzido
- [ ] 7.3 Amostrar `/products`, `/settings`, `/blog` e `/login` nos dois temas e em RTL para ver o efeito de `button` e `card` fora da fatia; corrigir regressões na base, não na tela; registrar em `final-audit.md`. Verificar com as 4 telas anotadas

## 8. Demais componentes `ui/` (frontend)

- [ ] 8.1 Atualizar `tabs`, `dialog`, `select`, `command`, `breadcrumb` e os restantes de `components/ui/` ao padrão do grupo 3, um commit por componente, com testes das variantes. Verificar com `yarn --cwd packages/frontend test ui/` e abrindo cada um nos dois temas e em RTL
- [ ] 8.2 Adicionar `table`, `textarea` e `pagination` (CLI do shadcn com revisão de diff ou código copiado, sem pacote novo) sem sobrescrever `sidebar.tsx`, `form.tsx`, `button.tsx`. Verificar com `git diff --stat` mostrando só arquivos novos ou alterações intencionais e `git status` sem `package.json` nem `yarn.lock`
- [ ] 8.3 `switch`: exige `@radix-ui/react-switch`, que não está em `package.json`. Parar, listar o pacote em `design.md` e pedir ao dono `! yarn add @radix-ui/react-switch` dentro de `packages/frontend` (D14); só depois escrever `ui/switch.tsx` com teste (`role="switch"`, `aria-checked`). Verificar com `yarn --cwd packages/frontend test switch` ou, sem o pacote, com a pendência registrada
- [ ] 8.4 Criar o componente de estado vazio/erro/carregando reutilizável e testá-lo (vazio com ação, erro com "tentar de novo" em `role="alert"`, esqueleto), reaproveitando `LoadingSkeleton` e `BoundaryScreen` quando couber, sem duplicar. Verificar com os testes passando
- [ ] 8.5 Alinhar os tokens `--color-fd-*` do `fumadocs-ui` ao tema para `/docs`. Verificar com `/docs` nos dois temas

## 9. Marca (frontend; bloqueada até a pessoa responsável enviar o arquivo)

- [ ] 9.1 Receber a logo em `packages/frontend/public/logos/` (SVG preferido, claro/escuro ou `currentColor`); verificar com `grep -Ei "<script|on[a-z]+=|foreignObject"` sem resultado e tamanho ≤ 200 KB; sem o arquivo, não inventar logo e seguir para o grupo 10
- [ ] 9.2 Criar `components/brand/brand-logo.tsx` (variantes `icon` e `horizontal`, tema claro/escuro, nome acessível `Nav.brand`, símbolo `aria-hidden` ao lado do texto) com teste de nome acessível único e de variante por tamanho. Verificar com `yarn --cwd packages/frontend test brand-logo`
- [ ] 9.3 Trocar os usos de `JellyfishIcon` (`site-header`, `site-footer`, `integration-flow-diagram`, `Header/page` ou `layout/app-header`, `app-sidebar`, `section-sidebar`) e o fundo circular por `BrandLogo`. Verificar com `grep -rn JellyfishIcon packages/frontend/src` sem resultado
- [ ] 9.4 Adicionar `src/app/icon` e `src/app/apple-icon` a partir da logo e atualizar `metadata` de `layout.tsx` com o nome da marca. Verificar com `curl -I http://localhost:3000/icon.svg` retornando 200
- [ ] 9.5 Remover `jellyfish-icon.tsx` e `public/logos/feedback-pro-ant-*.svg` sem uso (confirmar com `grep` e `graphify explain`). Verificar com `type-check` e `build` passando
- [ ] 9.6 Registrar a regra da marca em `docs/FRONTEND_UI.md` e `public/LOGO_ACCESSIBILITY_GUIDE.md`. Verificar que o guia não cita mais a logo antiga

## 10. Autenticação e módulos autenticados (frontend)

- [ ] 10.1 Aplicar o visual (regras de minimalismo e tokens) a Login (incluindo 2FA), Cadastro e `AuthVisualPanel`; conferir `git status` antes (alteração local do dono em `register-form.tsx`) e esperar a divisão de `register-form.tsx` da change `split-large-frontend-components`. Verificar com os testes dos formulários e a auditoria nas quatro condições
- [ ] 10.2 `/products`, `/affiliate-links`: visual, estados vazio/erro/carregando e `table` com rolagem própria; esperar ou rebasear a divisão de `products-list.tsx`. Verificar com testes das telas e auditoria
- [ ] 10.3 Campanhas e `/automations`, `/bots`, `/reports`, `/notifications`: o mesmo. Verificar por auditoria e testes das telas alteradas
- [ ] 10.4 `/settings` (billing e credentials), `/profile`, `/users`: o mesmo; usar o cabeçalho existente (`Header/page` ou `layout/app-header`). Verificar por auditoria e testes das telas alteradas
- [ ] 10.5 Tabelas e listas no componente `table` com rolagem no próprio contêiner. Verificar sem rolagem horizontal da página a 320 px e a 375 px

## 11. Conteúdo público e áreas restritas (frontend)

- [ ] 11.1 `/blog`, `/blog/[slug]`, `/docs`, `/help`, `/terms`, `/privacy`, `/status`: visual, largura de linha, entrelinha e hierarquia h1→h3. Verificar com a auditoria e um único h1 por página
- [ ] 11.2 `/admin` e `/staff` (`admin-sidebar`, `staff-sidebar`): mesma navegação e estados; permissões inalteradas. Verificar que nenhum arquivo do backend mudou (`git status`)

## 12. Verificação integrada e conferência visual final (frontend)

- [ ] 12.1 Rodar a auditoria completa de todas as áreas nos dois temas, em RTL e com toque; cada requisito das quatro specs deve ter evidência em `final-audit.md`. Verificar sem violações sérias ou críticas
- [ ] 12.2 Procurar estilos avulsos que contrariam o sistema (`rounded-full` em botões, `text-[`, cores literais, gradientes, `shadow-(md|lg|xl|2xl)`, `backdrop-blur`) em todo `src/`; justificar cada exceção. Verificar com `grep` e a lista no `final-audit.md`
- [ ] 12.3 Rodar `yarn --cwd packages/frontend type-check`, `test`, `lint:check` e `yarn build`; repetir a medição da 7.1 para o site fechado. Verificar que passam e, com `git status`, que nenhum arquivo do backend, `schema.prisma`, `package.json` nem `yarn.lock` mudou (salvo pacote que o dono instalou e registrou)
- [ ] 12.4 **Conferência visual final no navegador** (`playwright-cli`, frontend em `localhost:3000`): `/`, `/login`, `/register`, `/dashboard`, `/products`, `/settings`, `/blog`, `/docs`, `/rota-inexistente` em tema claro, tema escuro, árabe (RTL) e 375 px, com screenshots anexadas ao PR; verificar um efeito contínuo por viewport, movimento reduzido estático, sem rolagem horizontal, foco visível por Tab e menu lateral operável por teclado. Verificar com o roteiro anotado em `final-audit.md`

## Workflow follow-up

- `qa` valida os cenários das quatro specs (abre issues `[qa]` para defeitos); `devops` analisa só se o build ou o CI
  quebrar, e recebe a proposta de checar o orçamento de JavaScript em CI (item da #141).
- Dono: D1 a D15 do `design.md` já decididas (2026-10-28); decidir o destino das issues da seção "Conflitos" (nenhuma foi
  editada), instalar pacotes pendentes (`@radix-ui/react-switch` e os da #98) e arquivar `refine-frontend-layout-a11y`.
- Completar as 79 chaves da Landing que faltam em `es`, `zh`, `ja`, `ko` e `ar` (#150) e apagar os componentes e as
  chaves de `Stats` e `Testimonials` (#130).
- Arquivar esta change depois da revisão (`reviewer`) e conferir o resultado arquivado.
