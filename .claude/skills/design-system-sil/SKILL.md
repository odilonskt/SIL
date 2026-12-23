---
name: design-system-sil
description: Design system "Apple clean" do SIL - cores claro/escuro, verde neon só na ação principal, espaço em grade de 8, raios, esqueumorfismo contido (relevo por sombra), movimento de 150/200/400 ms, estados de tela, formulários, modais, navegação e fluxo do WhatsApp. Usar ao criar ou revisar qualquer tela, componente ou token do frontend, ao montar tela no Figma, ou ao conferir se uma mudança de UI segue o padrão. Layout responsivo e RTL ficam em ui-responsivo-docs; contraste e foco em a11y-docs.
---

# design-system-sil (a regra visual do SIL)

Fonte única: `packages/frontend/src/design-system/tokens.json`, aplicada em `packages/frontend/src/app/globals.css`.
Brand book completo: `docs/DESIGN_SYSTEM.md` (leia só a seção da tarefa). Artifact de origem:
https://claude.ai/artifact/BE6RjJVF3sxw3fXqKrpFLL. Montar tela no Figma: `figma-prompt.md` nesta pasta.

## Conceito Apple (o porquê das regras)

Clareza, deferência e profundidade. **Clareza:** uma ação principal por tela, texto curto, estado sempre dito em palavra. **Deferência:** o conteúdo é o protagonista; a interface some atrás dele (relevo só para dizer o que se aperta, o que se preenche e o que agrupa; sem textura nem moldura extra, neon só onde se age). **Profundidade:** camadas nítidas (página, card, diálogo) e movimento que mostra causa e efeito, nunca enfeite. Em dúvida entre mais um elemento e menos um, tire. Nunca copiar arte, texto ou marca da Apple.

## Cor (só token semântico, nunca `bg-gray-500` nem hex solto)

| Uso | Classe |
|---|---|
| Página | `bg-background` |
| Camada sobre a página (card, painel, diálogo) | `bg-card` |
| Superfície rebaixada (grupo da sidebar, skeleton, botão secundário) | `bg-muted` |
| Texto / texto secundário | `text-foreground` / `text-muted-foreground` |
| Linha decorativa / borda de controle | `border-border` / `border-input` |
| Ação principal da tela | `bg-primary text-primary-foreground` |
| Verde como texto ou ícone | `text-primary-text` (nunca `text-primary`: reprova no claro) |
| Estado | `success`, `warning`, `destructive` + `-soft` de fundo; sempre com palavra ou ícone |

- Verde neon = **uma** ação principal por tela (um botão primário ou um `StatCard` em destaque). Item ativo da sidebar usa tinta `foreground`, não neon.
- Borda de controle usa `input` (3:1); `border` é só filete.
- Proporção, significado e daltonismo: `ux-br-docs/references/cor-e-navegacao.md`.
- Tipografia (entrelinha, medida de linha, alinhamento): `tipografia.md`; cards: `cards.md`; design system e tendências: `sistema-e-tendencias.md`; botões e grade: `botoes-e-grade.md` (nesta pasta).

## Espaço, forma e profundidade

- Grade de 8: blocos irmãos 8, 16, 24 ou 32 px; seções 64 px (mobile) e 96 px (a partir de `md`). Nada de `py-[72px]`.
- Margem lateral 16 px (24 px a partir de `sm`). Padding de card 20 px (24 px a partir de `sm`). Texto corrido em `max-w-prose`.
- Card: `rounded-card` (20 px), `bg-card`, borda de 1 px, `shadow-card` (levemente elevado). Controles `rounded-md` (12 px), pílula `rounded-full`, diálogo `rounded-sheet` (no mobile vira bottom sheet).
- Esqueumorfismo contido, luz de cima, sem textura nem imagem: botão preenchido/outline/secundário `shadow-raised` e afunda no `:active` (`shadow-pressed`); ghost e link planos; input, textarea, select e trilho de abas rebaixados (`shadow-well`); `shadow-layer` só no que flutua (diálogo, menu, painel). Desabilitado não tem relevo; o anel de foco fica por cima; com movimento reduzido nada se desloca. Neomorfismo (`neu-panel`) só em painel decorativo ou card de número sobre o fundo da página, nunca em botão, campo ou estado.
- Alvo mínimo 24 px; 44 px em toque. Foco: anel sólido de 3 px (`ring`) com 2 px de offset.

## Tipografia

Pilha do sistema, SF Pro primeiro. **No código, o teto do projeto vale mais que o token** (`src/app/minimal-ui-source.test.ts`, do briefing do dono): pesos 400, 500 e 600 apenas, nada de valor arbitrário (`text-[..]`), no máximo 6 tamanhos na Landing. Então `title-lg` vira `text-3xl font-semibold tracking-tight` e `stat` vira `text-3xl sm:text-4xl font-semibold`. Estilos: `display` 48 (uma por página pública), `title-lg` 32 (título da página), `title` 24, `headline` 20 (título de card), `body` 16, `body-sm` 14, `label` 14/500 (rótulo e botão), `caption` 12, `stat` 40. Mais espaço acima do título que abaixo.

## Movimento e interação

150 ms (hover, foco, aba), 200 ms (fade, diálogo), 300 ms (entrada de página), 400 ms (painel lateral e sheet ao abrir; fechar em 200 ms), sempre `ease-out`. No máximo um efeito por tela, sem loop (exceção: spinner local do botão), sem contagem animada. Movimento reduzido = troca instantânea (`motion-reduce:`).

Skeleton: bloco parado (`data-slot="skeleton"`), sem pulso nem brilho, com a forma do conteúdo. Padrões de tela: `PageHeader`, `EmptyState`, `RuleBlock` e `LoadError` de `components/ui`; grade entra com `stagger-in`; tabela vira cartões no celular com `table-stack` + `data-label`. Card clicável usa `interactiveCard` (borda firma e sobe 2 px em 200 ms). Já aplicado: botão muda de cor em 150 ms e desce 1 px ao pressionar (sem escala); campo anima borda e foco em 150 ms; página do dashboard entra com fade e 6 px em 300 ms (`animate-page-in`); `Sheet` abre em 400 ms; `Dialog` vira bottom sheet abaixo de `sm` e centraliza a partir de `sm`. No JS use `MOTION_DURATION` e `useMotionPreferences()` de `src/lib/motion.ts`; no CSS, as classes `duration-150|200|400` e `ease-out`.

## Tela, formulário, modal

- **Quatro estados em toda tela de dados:** carregando (skeleton com o formato da lista), vazio (explica e oferece a primeira ação), erro ("Tentar de novo", sem detalhe técnico), dados.
- **Formulário:** rótulo sempre visível; erro junto do campo e anunciado; foco no primeiro campo inválido; `autoComplete` certo.
- **Modal só para decisão.** Título diz o que vai acontecer ("Excluir este bot?"); botões com verbo e objeto ("Excluir bot" / "Cancelar"); destrutivo por último, foco inicial em Cancelar. Um modal por vez.
- **Bloqueio do produto** (`RuleBlock`): título do que foi barrado, `Regra` com a regra exata, `Tentar de novo` com quando abre ou o que mudar. Nunca "erro" genérico.
- Sem toast: o retorno fica no lugar da ação (Alert, texto no botão, região viva).

## Texto e produto

- Português do Brasil primeiro; toda chave nova existe nos 7 idiomas (pt, en, es, zh, ja, ko, ar), senão a tela quebra.
- Nunca prometer venda, renda ou comissão. Dado sem fonte real aparece como "Exemplo"; número desconhecido, `—`.
- WhatsApp é canal não oficial (Baileys): termo de risco com caixa **desmarcada** antes do QR. Chave de loja é por usuário ("sua chave de loja").
- Direção: `start`/`end`, nunca `left`/`right`; árabe espelha o layout.
- Validar em 320, 390, 768, 1024 e 1440 px, em claro, escuro e RTL.

## Ao mudar o sistema

Token novo entra no `tokens.json`, depois no `globals.css` e no `docs/DESIGN_SYSTEM.md`, no mesmo PR. Não confirmado pelo dono (não decidir sozinho): os dois cortes de largura (768 px da sidebar e 1024 px do menu público), o padding de card abaixo de `sm` (20 px) e os raios `sm`, `md` e `sheet`, que são valores assumidos.
