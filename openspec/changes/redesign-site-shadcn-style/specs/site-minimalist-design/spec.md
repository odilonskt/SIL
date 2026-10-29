## ADDED Requirements

### Requirement: Landing enxuta
A Landing SHALL ter no máximo 7 elementos `section` dentro de `main`, na ordem Hero, Recursos, Como funciona,
Integrações, Preços (opcional), FAQ e CTA final, e SHALL NOT montar seção de números ou de depoimentos que não venham
de dado real.

#### Scenario: Contagem de seções
- **WHEN** a Landing é aberta em qualquer idioma e a contagem `document.querySelectorAll("main > section").length` é feita
- **THEN** o resultado é no máximo 7 (6 quando Preços não entrar)

#### Scenario: Sem prova social inventada
- **WHEN** o código de `app/page.tsx` e de `components/home/` é pesquisado por `StatsSection` e `TestimonialsSection`
- **THEN** nenhum dos dois é montado na página, e os valores fixos (`50K+`, `2.5M+`, `99.9%`) não aparecem em `/`

### Requirement: Visão geral do dashboard enxuta
A visão geral (`/dashboard`) SHALL exibir no máximo 5 blocos de conteúdo, cada um dentro de um único `Card` (a linha
de cartões de número conta como um bloco), sem diagrama decorativo animado e sem componente Magic UI dentro de bloco
de dados.

#### Scenario: Contagem de blocos
- **WHEN** a visão geral é aberta com um usuário comum autenticado
- **THEN** há no máximo 5 blocos de conteúdo e nenhum deles é o diagrama de automação (`AnimatedBeam`) nem o carrossel de marketplaces

#### Scenario: Números sem animação de entrada
- **WHEN** a visão geral termina de carregar
- **THEN** cartões, gráficos e listas aparecem sem `BlurFade`, `MagicCard` nem outro componente de `magicui/` envolvendo o bloco de dados

### Requirement: Hierarquia tipográfica por escala, sem valores soltos
A Landing, a visão geral e o shell SHALL usar a escala de tamanhos do Tailwind (no máximo 6 tamanhos distintos
`text-*` nos arquivos da Landing), pesos `font-normal`, `font-medium` e `font-semibold` apenas, e nenhum valor
arbitrário de texto ou espaçamento (`text-[`, `py-[`, `px-[`).

#### Scenario: Valores arbitrários
- **WHEN** os arquivos da Landing, da visão geral e do shell são varridos por `text-[`, `py-[`, `px-[`, `font-bold`, `font-extrabold` e `font-black`
- **THEN** não há nenhuma correspondência

#### Scenario: Tamanhos decrescentes
- **WHEN** uma página tem h1, h2 e h3
- **THEN** o tamanho computado de h1 é maior que o de h2, que é maior que o de h3, e o corpo de texto tem pelo menos 16 px

### Requirement: Espaço generoso entre seções, sem divisores
Seções da Landing SHALL usar o token de respiro `py-section` (64 px abaixo de 768 px e 96 px a partir dele), cartões
SHALL usar `p-card`, e SHALL NOT haver linha divisória (`border-t` ou `border-b`) entre seções.

#### Scenario: Distância entre seções
- **WHEN** a distância entre o fim do conteúdo de uma seção e o início da seguinte é medida a 1440 px e a 375 px
- **THEN** é de pelo menos 96 px a 1440 px e de pelo menos 64 px a 375 px

#### Scenario: Sem linhas entre seções
- **WHEN** os arquivos de seção da Landing são varridos por `border-t` e `border-b` no elemento `section`
- **THEN** não há nenhuma correspondência

### Requirement: Só tokens semânticos, sem gradiente decorativo nem sombra pesada
O corpo da Landing, da visão geral e do shell SHALL usar apenas tokens semânticos de `globals.css` para cor e SHALL NOT
usar gradiente decorativo, cor literal, sombra acima de `shadow-sm`, `backdrop-blur` nem escala no hover; logos de
integração SHALL ser neutras. A máscara `.marquee-fade` da faixa de integrações é funcional e fica fora da regra.

#### Scenario: Logos de integração neutras
- **WHEN** a faixa de integrações é exibida
- **THEN** cada logo usa `text-muted-foreground` (com `text-foreground` no hover) e nenhum arquivo da seção contém `#hex`

#### Scenario: Varredura de estilos proibidos
- **WHEN** os arquivos da Landing, da visão geral e do shell são varridos por `bg-gradient`, `from-`, `via-`, `to-`, classes de cor com número (`blue-500`), `#[0-9a-f]{3,8}`, `shadow-(md|lg|xl|2xl)`, `backdrop-blur`, `hover:scale` e `active:scale`
- **THEN** não há nenhuma correspondência, exceto as justificadas em `final-audit.md`

#### Scenario: Erro sem cor literal
- **WHEN** o bloco de métricas da visão geral falha ao carregar
- **THEN** o erro é exibido com `Alert` de variante destrutiva (token `destructive`) e não com classes `border-red-200` ou `bg-red-50`

### Requirement: Magic UI só em detalhes pontuais
Componentes de `src/components/magicui/` SHALL ser usados apenas como detalhe, nunca como corpo da tela: a Landing
importa no máximo 2 componentes distintos (previstos `Marquee` e `BlurFade`), a visão geral com o shell no máximo 1, e
no máximo um efeito contínuo ou interativo fica visível por viewport. O `BlurFade` ocorre uma vez, abaixo da primeira
dobra, sem cascata e nunca no título ou na descrição do herói.

#### Scenario: Importações de Magic UI
- **WHEN** os arquivos de `app/page.tsx`, `components/home/`, `app/dashboard/page.tsx`, `components/dashboard/` e `components/layout/` são varridos por importações de `@/components/magicui/`
- **THEN** a Landing importa no máximo 2 módulos distintos e a visão geral com o shell no máximo 1

#### Scenario: Um efeito contínuo por viewport
- **WHEN** a Landing é rolada de cima a baixo a 1440 px e a 375 px
- **THEN** em nenhuma posição de rolagem há mais de um efeito contínuo visível ao mesmo tempo, e o herói não tem nenhum

#### Scenario: Informação nunca depende do efeito
- **WHEN** o efeito de uma seção é desativado
- **THEN** todo o texto e todos os logos da seção continuam presentes e legíveis

### Requirement: Todo efeito Magic UI tem alternativa estática
Cada componente Magic UI em uso SHALL ter alternativa estática sob `prefers-reduced-motion: reduce`, com o mesmo
conteúdo: `BlurFade` mostra o conteúdo de imediato, sem deslocamento nem desfoque; `Marquee` exibe todos os itens uma
única vez, em linha que quebra, sem cópias visíveis e sem rolagem horizontal; `AnimatedBeam`, se usado, desenha a linha
sem movimento.

#### Scenario: Movimento reduzido na Landing
- **WHEN** a Landing é aberta com `prefers-reduced-motion: reduce` emulado
- **THEN** `document.getAnimations().filter(a => a.effect.getTiming().iterations === Infinity)` é vazio, a faixa de integrações mostra cada logo uma vez e não há rolagem horizontal

#### Scenario: Componente sem a regra
- **WHEN** o teste de componente de `BlurFade` e de `Marquee` roda com `matchMedia("(prefers-reduced-motion: reduce)")` verdadeiro
- **THEN** o conteúdo está visível sem `opacity: 0` nem `filter: blur` em `style`, e as cópias do `Marquee` têm `aria-hidden` e a classe que as oculta em movimento reduzido

### Requirement: Componente Magic UI entra por cópia, sem dependência nova
Todo componente Magic UI novo SHALL ser copiado para `src/components/magicui/<nome>.tsx` pelo padrão shadcn, adaptado
aos tokens e a `useMotionPreferences`, usando só pacotes já declarados em `packages/frontend/package.json` (hoje
`motion`, `clsx`, `tailwind-merge`) e sem importar componentes de domínio. Se exigir pacote ausente, a tarefa SHALL
parar e listá-lo para o dono instalar com `yarn add`; agentes não editam `yarn.lock`.

#### Scenario: Nenhuma dependência alterada
- **WHEN** a change termina e `git diff --stat -- packages/frontend/package.json yarn.lock` é executado
- **THEN** a saída é vazia (ou só contém pacotes que o dono instalou e registrou em `design.md`)

#### Scenario: Componente exige pacote novo
- **WHEN** o código de um componente Magic UI importa um pacote que não está em `package.json`
- **THEN** a tarefa registra o nome e a versão do pacote em `design.md`, não escreve o componente e aguarda o dono rodar `yarn add`

### Requirement: Mesmo resultado em claro, escuro, árabe e 375 px
A Landing, a visão geral e o shell SHALL manter contraste (texto ≥ 4,5:1; foco e bordas de controle ≥ 3:1), ausência de
rolagem horizontal e layout espelhado nos temas claro e escuro, em árabe (`dir="rtl"`) e em viewport de 375 px, com
setas e ícones direcionais espelhados em RTL e classes lógicas (`start-*`, `end-*`, `ms-*`, `me-*`) no lugar de lado
físico.

#### Scenario: Auditoria nas quatro condições
- **WHEN** `packages/frontend/scripts/a11y-audit.js` roda em `/` e em `/dashboard` em tema claro, tema escuro, com o cookie `NEXT_LOCALE=ar` e a 375 px
- **THEN** `overflow.horizontalScroll` é `false` e `axe.violations` (sérias e críticas) é vazio nas quatro condições

#### Scenario: Seta do botão em árabe
- **WHEN** o botão principal do herói é exibido com `dir="rtl"`
- **THEN** a seta aponta para o início da linha (espelhada) e o deslocamento no hover, se existir, vai na mesma direção

### Requirement: Menu lateral e barra superior minimalistas
O menu lateral SHALL marcar o item ativo com `aria-current="page"` e com o token `sidebar-accent`, sem cor própria por
item, e a barra superior SHALL conter no máximo título, busca, alternador de tema, notificações e menu da conta, sem
`backdrop-blur`, com o mesmo conteúdo em 1440 px e em 375 px (onde o menu lateral abre como painel).

#### Scenario: Item ativo
- **WHEN** o usuário está em `/dashboard`
- **THEN** o item "Dashboard" tem `aria-current="page"` e é o único destacado

#### Scenario: Barra superior a 375 px
- **WHEN** `/dashboard` é aberta a 375 px
- **THEN** a barra mostra o gatilho do menu, o título, o tema, as notificações e a conta sem rolagem horizontal, a busca continua disponível, e o menu lateral abre como painel operável por teclado
