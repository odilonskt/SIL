# Padrões de UI do frontend (respiro, responsividade e acessibilidade)

Regras que as telas públicas, de autenticação e o shell do dashboard seguem, e como auditar. Requisitos formais:
`openspec/changes/refine-frontend-layout-a11y/specs/` (`frontend-layout-rhythm` e `frontend-accessible-structure`);
transições e movimento reduzido: `openspec/specs/frontend-accessible-motion/`.

Cores, raios, sombra, tipografia e movimento vêm do design system: `docs/DESIGN_SYSTEM.md` (tokens em `packages/frontend/src/design-system/tokens.json`, aplicados em `globals.css`).

## Respiro (espaçamento)

Três tokens nomeados em `packages/frontend/src/app/globals.css` (bloco `@theme static`), com degrau responsivo:

| Token | Utilitários | Telas pequenas | A partir de `sm` (640 px) | A partir de `md` (768 px) |
|---|---|---|---|---|
| `--spacing-gutter` | `px-gutter`, `gap-gutter` | 1rem | 1.5rem | 1.5rem |
| `--spacing-card` | `p-card` | 1.25rem | 1.5rem | 1.5rem |
| `--spacing-section` | `py-section` | 4rem | 4rem | 6rem |

- Margem lateral da página: `px-gutter` (nunca menos de 16 px, inclusive a 320 px).
- Espaço interno de cartão: `p-card`. Espaço entre seções da Landing: `py-section`.
- Espaço entre blocos irmãos usa só os passos 2, 4, 6 e 8 da escala do Tailwind (8, 16, 24 e 32 px) e é maior ou igual
  ao espaço interno dos blocos.
- Títulos têm mais espaço acima do que abaixo; texto corrido tem largura máxima (`max-w-prose`, cerca de 65
  caracteres) para ficar entre 45 e 75 por linha.
- Não definir espaçamento avulso (`py-[72px]`) nas telas desta fatia.

## Responsividade

- Sem rolagem horizontal da página a partir de 320 px, nem com zoom de 200%. Tabelas e elementos largos rolam dentro do
  próprio contêiner.
- A navegação nunca some: abaixo de `lg` (1024 px) o cabeçalho público usa um menu; no shell do dashboard a busca continua
  disponível abaixo de `lg` (como segunda linha do cabeçalho).
- Direção lógica: usar `start-*`, `end-*`, `ps-*`, `pe-*`, `ms-*`, `me-*` e `text-start`/`text-end` em vez de
  `left`/`right`, para o layout espelhar em árabe (`dir="rtl"`).

## Alvos de toque

- Mínimo de 24×24 px em qualquer dispositivo e 44×44 px em ponteiro grosseiro (toque).
- `Button` e `Input` já elevam a altura para 44 px com a variante `pointer-coarse:`; não repetir nas telas.

## Foco e contraste

- Todo controle focável mostra indicador de foco com contraste ≥ 3:1 contra o fundo adjacente. O token `--ring` do tema
  claro é `oklch(0.55 0 0)` (4,88:1 sobre `--background`, 4,48:1 sobre `--muted`); o `Input` usa anel de 2 px.
- Texto secundário (`text-muted-foreground`) mantém ≥ 4,5:1 inclusive sobre `--muted`, `--secondary` e `--accent`
  (5,04:1 no tema claro).
- Usar os tokens semânticos, nunca cores literais (ver `packages/frontend/CLAUDE.md`).

## Auditoria em navegador

O jsdom não mede layout nem contraste. O roteiro roda no navegador real com o `playwright-cli` e o `axe-core`, a partir
da **raiz do repositório**, com o frontend em **`http://localhost:3000`**:

> Use `localhost`, não `127.0.0.1`, **para o frontend**. No `next dev` do Next 16, abrir a página por uma origem fora de
> `allowedDevOrigins` (o padrão só aceita `localhost`) não hidrata: o HTML chega, mas o React não assume e componentes de
> cliente (alternador de tema, menu móvel, estados dos formulários) não aparecem. A auditoria em `127.0.0.1` parece
> funcionar, mas mede só o HTML do servidor. A regra de `127.0.0.1` do `docs/DEVELOPMENT.md` vale para o backend e o banco.
> Se a auditoria mostrar o alternador de tema ausente, confira a origem.

```bash
playwright-cli open http://localhost:3000/login          # abre o navegador (uma vez)
playwright-cli resize 390 900                            # largura a auditar: 320, 390, 768, 1024 ou 1440
playwright-cli goto http://localhost:3000/login
playwright-cli run-code "async page => { await page.waitForSelector('button[aria-label=Tema]', { timeout: 15000 }) }"   # espera hidratar
playwright-cli run-code --filename=packages/frontend/scripts/a11y-audit.js
```

O resultado é um JSON com: `overflow.horizontalScroll` (deve ser `false`), `targets` (menor controle e quantos têm
menos de 24 e de 44 px), `focus.contrastVsBackdrop` (anel do primeiro controle que recebe Tab, ≥ 3) e
`axe.violations` (só sérias e críticas, deve ser vazio).

Variações:

```bash
playwright-cli eval "document.documentElement.classList.toggle('dark', true)"   # tema escuro (false = claro); depois da hidratação, antes do run-code
playwright-cli cookie-set NEXT_LOCALE ar --domain=localhost   # árabe (RTL); remover com cookie-delete NEXT_LOCALE; depois, goto
playwright-cli -s=touch open http://localhost:3000/login --mobile   # emulação de toque (ponteiro grosseiro)
playwright-cli -s=touch run-code --filename=packages/frontend/scripts/a11y-audit.js
```

Páginas autenticadas (`/dashboard`) exigem login na janela do navegador antes de rodar o roteiro. O `run-code` não tem
`require` nem acesso a arquivos: o script injeta o `axe-core` com `addScriptTag({ path })`, resolvido a partir da raiz.

A linha de base anterior às mudanças e o resultado final ficam em
`openspec/changes/refine-frontend-layout-a11y/baseline-audit.md` e `final-audit.md`.

## Formulários

Referência: `packages/frontend/src/components/auth/login-form.tsx` (e `register-form.tsx`). Mantém `react-hook-form` + `zod`;
a camada de acessibilidade vem de `components/ui/form.tsx`.

- Estrutura por campo: `Form` > `FormField` > `FormItem` > `FormLabel` + `FormControl` (envolve o `Input`) + `FormMessage`.
  O rótulo é sempre visível (nunca só `placeholder`). `FormControl` liga `aria-invalid` e `aria-describedby` à
  mensagem de erro, então não repita esses atributos à mão.
- No envio inválido o `react-hook-form` foca o primeiro campo inválido: passe `{...field}` ao `Input` para a `ref` chegar
  ao elemento.
- Erro do servidor vai em um `Alert variant="destructive"` (já tem `role="alert"`, é anunciado sem o usuário procurar) e
  os campos preenchidos são preservados, exceto a senha: `form.resetField("password")` no `catch`.
- `autoComplete`: `email` no e-mail, `name` no nome, `current-password` no login, `new-password` no cadastro e na
  confirmação, `one-time-code` (com `inputMode="numeric"`) no código de 2FA.
- Mostrar/ocultar senha: `Button variant="ghost" size="icon"` posicionado no fim do campo (`end-1`, com `pe-12` no
  `Input`), com `aria-pressed` e nome que descreve a ação ("Mostrar senha" / "Ocultar senha"). O `Button` já tem
  alvo de 44 px em ponteiro grosseiro. Ícones dentro do campo: `start-3` no ícone e `ps-10` no `Input`.
- Checkbox: coloque o `Checkbox` dentro do `FormLabel` (linha inteira clicável, `min-h-6` e `pointer-coarse:min-h-11`),
  porque o controle nativo mede só 16 px.
- As telas de autenticação usam `AuthShell` (skip link, tema e `main`) e margem lateral `px-gutter`.

```tsx
<FormField
  control={form.control}
  name="email"
  render={({ field }) => (
    <FormItem>
      <FormLabel className="text-sm font-medium">Email</FormLabel>
      <div className="relative">
        <Mail className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <FormControl>
          <Input
            type="email"
            placeholder="seu@email.com"
            className="h-12 ps-10"
            autoComplete="email"
            {...field}
            disabled={isLoading}
          />
        </FormControl>
      </div>
      <FormMessage />
    </FormItem>
  )}
/>
```

## Regiões live e teste axe

- `LiveRegion` (`components/ui/live-region.tsx`) anuncia mudanças sem navegação: renderiza `role="status"`,
  `aria-live="polite"` e `aria-atomic="true"`, oculto visualmente por padrão (`visible` o mostra). Renderize-o sempre
  (mesmo vazio) e troque só o texto, com as chaves `Live.loading`, `Live.results` (`{count}`) e `Live.saved` de
  `messages/*.json`. Erros continuam em `Alert` (`role="alert"`); `FormMessage` já usa `role="alert"` quando há erro.
- Em testes, `src/test-utils/intl.tsx` (`renderWithIntl(ui, "pt" | "en")`) fornece o `NextIntlClientProvider` e
  `src/test-utils/axe.tsx` (`expectNoA11yViolations(container)`) roda o `axe-core` com `color-contrast` desligado, porque o
  jsdom não calcula estilos. Contraste e layout continuam no navegador, em `scripts/a11y-audit.js`. Um teste por tela fica
  em `src/test-utils/screens.a11y.test.tsx`; componentes de servidor (`getTranslations`) são chamados como função e o
  resultado é renderizado.

## Cabeçalho responsivo e textos em telas traduzidas

- **Ponto de corte em `lg` (1024 px), não em `md`.** O cabeçalho completo (links, idioma, tema, Entrar e Cadastrar,
  cerca de 331 px só no bloco da direita) estourava a janela em 48 px a 768 px e em 56 px a 320 px. Abaixo de `lg` o
  `SiteHeader` mostra só logo, alternador de tema e o botão de menu; links, idioma, Entrar e Cadastrar ficam no painel.
  A partir de `lg` aparece o cabeçalho completo e o botão de menu some. Todo destino do desktop existe no painel.
- **`MobileNav` é uma ilha de cliente** (`components/home/mobile-nav.tsx`, sobre `ui/sheet.tsx`). O componente de
  servidor `SiteHeader` traduz tudo com `getTranslations("Nav")` e passa strings prontas como props (`menuLabel`,
  `title`, `links`, `login`, `register`); o seletor de idioma entra como filho. O Radix Dialog prende o foco, fecha com
  Esc e devolve o foco ao botão. O painel abre do lado final do texto: `side="left"` em RTL (calculado no servidor com
  `getLocaleDirection`).
- **Texto novo em tela traduzida = chave nos 7 arquivos de `messages/`** (`pt`, `en`, `es`, `zh`, `ja`, `ko`, `ar`).
  O loader não tem fallback: chave ausente vira erro na tela. O teste `src/i18n/messages.test.ts` cobre o namespace
  `Nav` (mesmas chaves em todos os arquivos); chave nova fora de `Nav` precisa ser conferida à mão enquanto o arquivo
  inteiro não for coberto.

## Shell do dashboard

Referência: `packages/frontend/src/components/layout/dashboard-shell.tsx` e `app-sidebar.tsx` (texto fixo em português).

- **Busca abaixo de `lg`**: vira uma segunda linha do cabeçalho (`lg:hidden`); a partir de `lg` fica na linha do título
  (`hidden lg:flex`). O corte é `lg` porque, com a barra lateral aberta, a 768 px a busca inline estoura o cabeçalho.
  O título usa `min-w-0` + `truncate` e o bloco da direita é `shrink-0`, para o cabeçalho nunca passar da janela. As duas têm o nome acessível "Buscar produtos, feedbacks..." e enviam para `/products?search=`.
- **Notificações é um `Link`** para `/notifications` com `buttonVariants({ variant: "ghost", size: "icon" })`. O nome
  acessível carrega a contagem ("Notificações" ou "Notificações, N não lidas"); o badge é só visual (`aria-hidden`) e
  limita o texto a `9+` sem afetar o nome.
- **Item ativo**: `SidebarMenuButton` emite `aria-current="page"` quando `isActive` (vale também para as barras de admin
  e staff, que usam `SectionSidebar`).
- **Landmarks**: o menu do `AppSidebar` fica em `<nav aria-label="Principal">`; o `SidebarInset` é um `div`, para que o
  `main#conteudo-principal` (`tabIndex={-1}`, `p-gutter`) seja o único `main` da tela.
- **Skip link**: `SkipLink` ("Pular para o conteúdo principal") é o primeiro elemento do shell e leva ao `main`.

## Minimalismo e Magic UI

Regras da change `redesign-site-shadcn-style` (spec `site-minimalist-design`), verificadas por
`packages/frontend/src/app/minimal-ui-source.test.ts` (tetos em constantes no topo do arquivo).

| Regra | Teto |
|---|---|
| Seções na Landing (`main > section`) | 7 (6 sem Preços): Hero, Recursos, Como funciona, Integrações, Preços (opcional), FAQ, CTA |
| Blocos na visão geral do dashboard | 5, um `Card` cada, sem `BlurFade` em bloco de dados |
| Tamanhos `text-*` na Landing | 6 distintos; pesos 400/500/600; sem `text-[`, `py-[`, `px-[` |
| Espaço entre seções | `py-section` (64 px, 96 px a partir de 768 px); sem `border-t`/`border-b` entre seções |
| Cor | só tokens semânticos; sem gradiente, cor literal, sombra acima de `shadow-sm`, `backdrop-blur`, escala no hover |
| Logos de integração | `text-muted-foreground` (hover `text-foreground`) |

**Magic UI só como detalhe.** Uso pontual permitido: `Marquee` (única faixa contínua da Landing, integrações) e
`BlurFade` (uma vez por seção, abaixo da primeira dobra, nunca no herói nem em dados). Saíram da Landing e da
visão geral: `LightRays`, `MagicCard`, `AnimatedBeam` (os arquivos seguem em `magicui/` e `ui/` até a poda da change
`clarify-design-system-boundary`). No máximo um efeito contínuo visível por viewport.

**Alternativa estática obrigatória**, lida via `useMotionPreferences()` (`lib/motion.ts`) ou por CSS
`motion-reduce:`: `BlurFade` nunca renderiza o conteúdo escondido no servidor nem em movimento reduzido (só esconde,
depois de hidratar, o que está abaixo da janela); `Marquee` mostra cada item uma vez, em linha que quebra, com as
cópias ocultas (`motion-reduce:hidden`) e sem `overflow-hidden`; a máscara `.marquee-fade` é desligada nesse modo.

**Copiar um componente novo do Magic UI**: sem CLI que instale pacote (ela pode tocar `yarn.lock`). Colar o código da
documentação em `src/components/magicui/<nome>.tsx`, revisar o diff, trocar cores por tokens, ramificar por
`useMotionPreferences()`, não importar componentes de domínio e usar só pacotes já em `package.json`
(`motion`, `clsx`, `tailwind-merge`). Se exigir pacote novo, parar e pedir ao dono o `yarn add`.

## Marca

A logo (SIL) é renderizada só por `components/brand/brand-logo.tsx` (`variant="icon"` ou `"horizontal"`: símbolo
mais o nome em HTML, vindo de `Nav.brand`). O SVG é inline e monocromático: herda `currentColor`, sem `#hex` em
`.tsx`, e a paleta da interface continua neutra. Fontes em `public/logos/sil/`; detalhes em
`public/LOGO_ACCESSIBILITY_GUIDE.md`.

## Fluidez e experiência de uso

Padrões do design system aplicados no frontend (valores em `docs/DESIGN_SYSTEM.md`, raciocínio na skill `frontend-apple`).

| Padrão | Onde está | Regra |
|---|---|---|
| Skeleton por página | `src/app/**/loading.tsx` e `components/skeletons/` | Toda rota com `page.tsx` tem `loading.tsx` com esqueleto no formato da tela. O teste `src/app/loading-per-page.test.ts` falha se faltar. Receita: skill `skeleton-por-pagina`; qual loader usar: `tipo-de-loading` |
| Skeleton animado | `components/ui/skeleton.tsx` | Pulso e brilho que varre o bloco (`animate-shimmer`, 1,6 s); parado com movimento reduzido |
| Card interativo | `interactiveCard` e `<Card interactive>` em `components/ui/card.tsx` | Borda firma e sobe 2 px em 200 ms no hover e quando um link de dentro recebe foco; sem sombra; parado com movimento reduzido |
| Menu lateral | `components/ui/sidebar.tsx` | Item de 40 px, cor e fundo em 150 ms, item atual em tinta; abaixo de 768 px vira painel |
| Entrada suave | utilitário `reveal` em `globals.css` | Fade e 12 px guiados pela rolagem, só em CSS e só onde o navegador suporta; sem movimento reduzido a página já aparece pronta |
| Rolagem suave | `html` em `globals.css` | `scroll-behavior: smooth` com `scroll-padding-top` do cabeçalho; `auto` com movimento reduzido |
| Selos de estado | `components/ui/badge.tsx` | `success`, `warning` e `destructive` em fundo suave com ponto e palavra; o neon fica para a ação principal |
| Chaves de loja | `components/affiliate-links/marketplace-key-cards.tsx` | Um card por tipo de link de afiliado; o card abre um modal só com o formulário daquela loja; a chave nunca volta preenchida |
| Comprovante | `/settings/billing/comprovante/[id]` | Aberto pelo histórico de pagamentos; mostra só o que o registro tem, imprime ou salva em PDF, e diz que não é nota fiscal |

Tetos de minimalismo que valem mais que o token de tipografia: pesos 400, 500 e 600, sem valor arbitrário (`text-[..]`) e no máximo 6 tamanhos na Landing (`src/app/minimal-ui-source.test.ts`).
