# Design

## Context

Ver `proposal.md` (Why). Referência visual: mockup "SaaS de Afiliados" (artefato com 11 telas, desktop e mobile), usado
só para layout, respiro e comportamento responsivo. A marca, as fontes e a paleta atuais ficam.

Estado atual relevante (observado no código):

- Next 16, React 19, Tailwind 4.1, tokens semânticos em `globals.css`, primitivas shadcn em `components/ui/`, tema por
  `next-themes`, `next-intl` com 7 idiomas (`pt`, `en`, `es`, `zh`, `ja`, `ko`, `ar`) e `dir` definido no
  `app/layout.tsx`. `request.ts` carrega só o arquivo do idioma ativo, sem fallback: chave ausente aparece como erro.
- A Landing (`components/home/*`) é traduzida com `next-intl`. Login, Cadastro e `DashboardShell` têm texto fixo em
  português.
- `SiteHeader`: a navegação é `hidden md:flex`, sem alternativa abaixo de `md`.
- `DashboardShell`: a busca é `hidden sm:flex`; o botão de notificações usa `router.push` e o contador é um badge sem
  texto acessível. A barra lateral (`ui/sidebar.tsx`, que vira `Sheet` no mobile) não marca o item ativo com
  `aria-current` e `AppSidebar` não tem região `nav` nomeada.
- `ui/form.tsx` já liga `aria-invalid` e `aria-describedby` ao erro, mas nenhum arquivo o importa. `login-form.tsx` e
  `register-form.tsx` usam `register` direto, sem associar o erro ao campo. O Login tem layout dividido com
  `AuthVisualPanel`; o Cadastro é um cartão centralizado, e os dois repetem a estrutura (o Login duas vezes, no passo
  de 2FA). Não há `<main>` nem skip link nessas telas.
- Não há skip link em nenhuma página. `ui/alert.tsx` já usa `role="alert"`.
- Controles: `Button` tem `h-9` e `h-10` (36 e 40 px), `Input` tem `h-9`, foco do `Input` é `ring-1`.
- Contraste, calculado a partir dos tokens (luminância de cinza em oklch, `Y = L³`), a confirmar no navegador:
  anel de foco do tema claro (`--ring: oklch(0.708)`) contra branco ≈ 2,6:1 (< 3:1); `--muted-foreground`
  (`oklch(0.556)`) contra `--muted` (`oklch(0.97)`) ≈ 4,3:1 (< 4,5:1). No tema escuro os mesmos pares ficam acima do mínimo.
- Testes de frontend: Jest + Testing Library; só há testes de `lib/` e do `auth-provider`. Não há `axe-core` nem
  Playwright como dependência do pacote (a CLI `playwright-cli` existe na máquina).
- `packages/frontend/AGENTS.md` manda ler o guia em `node_modules/next/dist/docs/` antes de escrever código. Não achei
  essa pasta em `packages/frontend/node_modules` (pode estar hoisted na raiz); a primeira tarefa de implementação
  confirma e lê o que for relevante.

### Premissas confirmadas (tarefa 1.1)

- Next instalado: 16.3.5. O guia está em `node_modules/next/dist/docs/` **na raiz do repositório** (hoisted), não em
  `packages/frontend/node_modules`. O padrão previsto para o `MobileNav` (componente de servidor traduz e passa os
  rótulos como props a um componente de cliente) é o que o guia descreve em "Server and Client Components".
- Tailwind instalado: 4.3.3. A variante `pointer-coarse` existe nessa versão.
- Não há nenhum `--spacing-*` no projeto hoje. Os tokens de respiro entram em um bloco `@theme { ... }` próprio (sem
  `inline`, para que os utilitários referenciem a variável) e o degrau responsivo é feito sobrescrevendo a variável
  dentro de uma media query. A confirmação final é o resultado visual da tarefa 2.1.
- Sem divergências que mudem as decisões abaixo.

## Goals / Non-Goals

**Goals:**
- Ritmo de espaçamento previsível, nomeado, reaproveitado pelas telas da fatia.
- Fechar as lacunas de responsividade e de acessibilidade listadas acima, com verificação repetível.
- Reaproveitar `ui/form.tsx`, `ui/sheet.tsx` e `ui/sidebar.tsx` em vez de criar componentes paralelos.

**Non-Goals:**
- Marca "Fluxo", fontes e paleta do mockup; Cadastro em 3 passos; Blog, Feed, Docs, Ajuda, Termos, Apoie, Minha conta;
  conteúdo de `/dashboard` além do shell; corrigir `left-*`/`pl-*` fora das telas da fatia; traduzir telas que hoje têm
  texto fixo.

## Decisions

### 1. Três tokens de respiro, o resto usa a escala padrão do Tailwind

`globals.css` ganha tokens nomeados para o que se repete e precisa mudar junto: margem lateral da página
(`gutter`, 1rem em telas pequenas e 1.5rem a partir de `sm`), espaço entre seções da Landing (`section`, 4rem e 6rem a
partir de `md`) e espaço interno de cartão (`card`, 1.25rem e 1.5rem). Espaço entre itens irmãos usa só os passos
2, 4, 6 e 8 da escala (8, 16, 24, 32 px), que são os valores que o mockup usa. Os números vêm do mockup (cartões com
20 px, grade com 16 px, conteúdo com 28 a 32 px) e do `Card` atual (`p-6`).

Alternativa descartada: um token para cada espaço (stack-sm, stack-md…). Duplicaria a escala do Tailwind sem ganho.
A forma exata de declarar tokens de espaçamento no Tailwind 4 (`--spacing-*` em `@theme`) e de torná-los responsivos
deve ser conferida no guia da versão instalada antes de implementar.

### 2. Foco e texto secundário: corrigir os tokens, não cada uso

O anel de foco do tema claro passa a um cinza mais escuro (alvo ≈ `oklch(0.55 0 0)`, ≥ 3:1 contra `--background`,
`--card` e `--muted`), e `--muted-foreground` do tema claro escurece levemente (alvo ≈ `oklch(0.52 0 0)`, ≥ 4,5:1
inclusive sobre `--muted`/`--secondary`/`--accent`). Alternativa descartada: manter os tokens e evitar texto
secundário sobre fundo suave. Não é verificável e quebra na próxima tela. Trade-off: o ajuste é global (todo o app no
tema claro muda um pouco de tom); por isso a auditoria passa por telas fora da fatia como amostra.

`Input` passa de `ring-1` para `ring-2` e o foco continua sem remover o outline sem substituto.

### 3. Alvos de toque no próprio `Button` e `Input`, por ponteiro

`buttonVariants` e `Input` ganham `pointer-coarse:` para elevar a área a 44 px (`min-h-11`, e `min-w-11` no ícone),
sem alterar o desktop (o variant `pointer-coarse` existe a partir do Tailwind 4.1; o projeto usa ^4.1.18). Alternativa
descartada: aumentar os botões em todos os dispositivos, o que muda a densidade do dashboard no desktop.

### 4. Skip link por tela, não no layout raiz

Um componente `SkipLink` (texto traduzido por `next-intl` na Landing, texto fixo em Login/Cadastro/shell) é incluído
por `SiteHeader`, pelo novo `AuthShell` e pelo `DashboardShell`, e aponta para `#conteudo-principal`, que cada um
declara no seu `<main tabIndex={-1}>`. Alternativa descartada: colocá-lo no `app/layout.tsx`. Páginas fora da fatia
não têm esse alvo, e um skip link que não leva a lugar nenhum é pior que nenhum.

### 5. `AuthShell` mínimo para Login e Cadastro

Um componente de casca com `<main id="conteudo-principal">`, skip link e o alternador de tema posicionado no lado final
(`end-4`), usado pelas três variantes (Login, passo de 2FA, Cadastro). O layout interno (dividido com painel visual, ou
cartão centralizado) continua nos formulários. Isso elimina a repetição do cabeçalho do Login e dá um único ponto para
espaçamento e landmarks. Se o Cadastro divergir mais do que o esperado, a variante dele mantém sua própria estrutura e
só reaproveita o skip link e o `main`.

### 6. Formulários passam a usar `ui/form.tsx`

Login, 2FA e Cadastro migram para `Form`/`FormField`/`FormItem`/`FormLabel`/`FormControl`/`FormMessage`, que já ligam
`aria-invalid` e `aria-describedby`, mantendo `react-hook-form` + `zod` e os mesmos schemas e mensagens. O
`react-hook-form` já foca o primeiro campo inválido no envio (`shouldFocusError`, padrão). Mostrar/ocultar senha ganha
`aria-pressed`, `autoComplete` correto (`email`, `current-password`, `new-password`, `one-time-code`) e a mensagem do
servidor continua no `Alert` (`role="alert"`). Alternativa descartada: criar um `FormField` novo; o que existe já faz o
trabalho.

### 7. Navegação móvel do cabeçalho público: `Sheet` + ilha de cliente

`SiteHeader` continua sendo componente de servidor. Um `MobileNav` de cliente, baseado em `ui/sheet.tsx` (Radix Dialog:
trava e devolve foco, fecha com Esc), recebe os links já traduzidos. O corte é em `lg` (1024 px), não em `md`: a linha de
base mostrou que a 768 px o cabeçalho completo (links + idioma, tema, Entrar e Criar conta, ≈ 331 px) estoura a janela
em 48 px, e é isso que causa a rolagem horizontal da Landing a 320 e 768 px (os marquees são cortados pelos pais e não
contribuem). Abaixo de `lg` o cabeçalho mostra logo,
alternador de tema e o botão de menu; links, seletor de idioma, Entrar e Criar conta ficam dentro do painel. O nome do
botão (`Nav.menu`) é nova chave nos 7 arquivos de `messages/`, assim como o texto do skip link. Alternativa descartada:
menu em CSS puro com `<details>`, que não prende o foco nem fecha com Esc.

### 8. `DashboardShell`: busca em segunda linha, notificações como link, barra lateral com `nav` e `aria-current`

Abaixo de `lg`, o formulário de busca vira uma segunda linha do cabeçalho (sem JS novo, sem esconder a função). O corte
ficou em `lg` e não em `sm` porque a auditoria do `/dashboard` mostrou que, com a barra lateral aberta, a 768 px o
cabeçalho com a busca inline estoura a janela em 59 px; a 320 px o título também empurrava o bloco da direita (15 px).
Por isso o título encolhe com reticências (`min-w-0` + `truncate`) e o bloco da direita não encolhe.
Notificações passam a `Link` com `buttonVariants` e nome acessível "Notificações, N não lidas"; o badge fica
`aria-hidden`. `SidebarMenuButton` (primitiva compartilhada) passa a emitir `aria-current="page"` quando ativo, o que
beneficia também as barras de admin e staff; `AppSidebar` envolve o menu em `<nav aria-label>`.

Achado na implementação (6.x): `ui/sidebar.tsx` usava a sintaxe do Tailwind 3 `w-[--sidebar-width]`, que no Tailwind 4
não vira `var()` (a forma é `w-(--sidebar-width)`). Resultado anterior a esta change: o espaço reservado da barra
lateral tinha largura 0 e a barra, fixa, cobria o início do conteúdo do dashboard a partir de `md`. Foi corrigido no
próprio primitivo (`w-(--sidebar-width)`, `w-(--sidebar-width-icon)`, `max-w-(--skeleton-width)`), porque sem isso o shell
não cumpre "sem conteúdo cortado". Também: `SidebarInset` passou de `<main>` para `<div>`, já que o shell declara o único
`main#conteudo-principal`. Mesma sintaxe antiga ainda existe em `ui/select.tsx`, `ui/dropdown-menu.tsx` e
`ui/chart.tsx`; ficam fora desta change e anotadas como follow-up.

### 9. Direção lógica nos arquivos tocados

Nos arquivos da fatia, `left-*`, `right-*`, `pl-*`, `pr-*`, `ml-*`, `mr-*` e `text-left/right` viram suas versões
lógicas (`start-*`, `end-*`, `ps-*`, `pe-*`, `ms-*`, `me-*`, `text-start/end`). Só onde o arquivo já será editado.

### 10. Verificação em dois níveis

- **Testes de componente (Jest + Testing Library):** `SkipLink` (primeiro foco, move o foco ao `main`), `MobileNav`
  (abre, contém os destinos, Esc fecha e devolve o foco), formulários (campo inválido tem `aria-invalid` e
  `aria-describedby`, foco no primeiro inválido, erro do servidor com `role="alert"`), rótulo das notificações.
- **Auditoria em navegador real (`playwright-cli` + `axe-core`):** o jsdom não calcula contraste nem layout.
  Roteiro fixo: larguras 320, 390, 768 e 1440; `scrollWidth <= innerWidth`; zoom 200%; Tab pela página; temas claro e
  escuro; idiomas `pt` e `ar`; `axe.run` sem violações sérias ou críticas. `axe-core` entra como devDependency (versão
  a conferir, com pelo menos duas semanas de publicação). O roteiro e o resultado ficam em um doc curto do repo.

## Risks / Trade-offs

- **Ajuste de tokens é global** → mudança de tom no tema claro do app inteiro. Mitigação: só contraste (diferença
  pequena de luminosidade), amostra de telas fora da fatia na auditoria, e reversão em um arquivo.
- **Texto novo em 7 idiomas** → traduções de `zh`, `ja`, `ko`, `ar` e `es` são curtas (skip link, menu), mas sem revisão
  nativa. Mitigação: textos mínimos e padrão, sinalizar para revisão; sem chave ausente (o teste de carregamento de
  mensagens cobre).
- **Deriva de tradução anterior a esta change** → `es`, `zh`, `ja`, `ko` e `ar` não têm 79 chaves da Landing (confirmado
  comparando as chaves dos arquivos com `pt.json`), e `request.ts` não tem fallback. Esta change garante só os textos
  novos (`Nav.skipToContent`, `Nav.menu`) nos 7 idiomas, com teste restrito a `Nav`. A auditoria da Landing em `ar` e nos
  outros idiomas incompletos vai mostrar mensagens ausentes que não são regressão desta change.
- **Refatorar Login e Cadastro para `ui/form.tsx`** → risco de regressão no login, incluindo 2FA. Mitigação: manter
  schemas, handlers e mensagens; testes de envio válido, inválido e erro de servidor antes de mexer no layout.
- **`ui/sidebar.tsx` é compartilhado** → `aria-current` aparece também em admin e staff. É uma melhoria, mas é efeito fora
  da fatia, registrado aqui.
- **Pontos do Tailwind 4.1 e do Next 16 não confirmados** (declaração de tokens de espaçamento, `pointer-coarse`, guia
  da versão em `node_modules`) → a primeira tarefa confirma antes de codar; se algum divergir, ajusta o design.
- **A Landing tem 10 seções e um rodapé** → substituir espaçamentos avulsos por tokens é mecânico, mas extenso; a
  tarefa agrupa por seção e verifica por tela, não por arquivo.
- **Ainda existem textos "FeedBack Pro" fixos** (`layout.tsx`, `login/page.tsx`, `app-sidebar.tsx`) → ficam, pois a
  marca é assunto da change `update-branding-favicon`.
