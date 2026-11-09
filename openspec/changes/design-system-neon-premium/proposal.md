## Why

### Contexto

O visual neon já está em `develop` (PR #355 `feat/frontend-redesign-neon-pages` e PR #364 `feat/frontend-a11y-responsive`).
Esta change é uma **spec de lacunas**: ela não repete o que já está entregue e não vale para nada fora das lacunas listadas.
Já existe hoje:

- `add-neon-green-tokens-and-animated-icons` (tarefas 1 a 4 concluídas): o neon `oklch(0.87 0.27 145)` (≈ `#16FF4C`)
  em `--primary`/`--accent` nos dois temas, `--ring` verde escuro no tema claro, o `AnimatedIcon` (`lucide-react` + `motion`)
  e o teste `globals-contrast.test.ts`.
- `redesign-neon-premium-ui` (grupos 2 e 3 concluídos): `--success`/`--warning`, `glow-primary`, `gradient-primary-soft`,
  `BrandLogo` em login, cadastro, docs, blog e status, `not-found`/`error`/`loading` e o estado "Verificando" em `/status`.
- `redesign-site-shadcn-style` / `minimal-ui-source.test.ts`: limites de seções, de tamanhos de texto e de Magic UI;
  uma só fonte web (Inter); `BlurFade` nunca esconde conteúdo no servidor.
- `frontend-accessible-motion` (spec principal) e `refine-frontend-layout-a11y`: movimento reduzido, foco, respiro e
  alvos de toque.

### Motivação (lacunas verificadas no código)

1. **A cor neon não está decidida.** O pedido fala em `#00FF88` ou `#39FF14`. O código usa um terceiro valor
   (≈ `#16FF4C`), e `src/design-system/tokens.json` (que nada importa) tem um quarto, `#aaff1b`. Contraste medido pela
   fórmula WCAG 2.x:

   | Cor | sobre `#0A0A0A` | sobre `#FFFFFF` | Croma OKLCH |
   |---|---|---|---|
   | `#00FF88` | 14,76:1 | 1,34:1 | 0,228 |
   | `#39FF14` | 14,60:1 | 1,36:1 | 0,286 |
   | `#E2E8F0` (texto) | 16,06:1 | 1,23:1 | — |
   | `#00753F` (verde de texto no claro) | — | 5,81:1 | — |

   As duas cores passam com folga no escuro e **as duas falham no branco**. Por isso, no tema claro o neon só pode ser
   fundo com texto escuro, nunca texto. Recomendação: **`#00FF88`** (ver `design.md` D1).
2. **Não existe uma regra de movimento comum.** `lib/motion.ts` tem só três durações e o `useMotionPreferences()`.
   Faltam regras para entrada, revelação na rolagem, parallax, stagger e microinterações, e não há limite de deslocamento
   nem de duração total.
3. **Tipografia e sombras não viraram tokens.** `--font-mono` aponta para `--font-geist-mono`, que não é carregada
   (`layout.tsx` só carrega Inter). As sombras são classes soltas, sem uma escala nomeada.
4. **Cobertura por página está desigual** (tabela em `design.md` D5). Na Home, a logo aparece só como ícone de 32 px dentro de
   um selo. `/status` não mostra latência nem o estado das integrações.
5. **`/status` já existe.** Ele não é uma página nova. Faltam latência e o estado das integrações, e não existe endpoint
   para as integrações.

## What Changes

- **Tokens** (`globals.css`, a única fonte): `--primary` passa para `#00FF88` (em OKLCH), mediante decisão humana. Entra
  `--primary-strong` (verde para texto e ícone no tema claro). `--foreground` do escuro passa para `#E2E8F0`. Entram
  `--shadow-card`/`--shadow-raised` e uma escala tipográfica nomeada. `--font-mono` passa a usar a pilha do sistema.
  `globals-contrast.test.ts` cobre os pares novos.
- **Sistema de movimento** em `lib/motion.ts`: durações, curvas, passo de stagger, deslocamento máximo e as primitivas
  `Reveal`, `Stagger` e `Parallax` (sobre `motion`, que já está instalado), todas lendo `useMotionPreferences()`.
  `BlurFade` continua sendo o revelador da Landing. As primitivas novas seguem as mesmas regras.
- **Páginas:** Home (logo em destaque), Docs, Blog, Dashboard, Login, Cadastro, Perfil e Produtos recebem só o que falta
  (tabela D5). Nenhuma página ganha afirmação nova sem fonte. O que for ilustrativo leva o rótulo "Exemplo".
- **`/status`:** latência medida no navegador do visitante, com rótulo honesto. O bloco "Integrações" só aparece quando
  o backend entregar o contrato de `design.md` D6. Sem histórico de uptime inventado.

## Capabilities

### New Capabilities
- `frontend-neon-tokens`: cor neon decidida, texto, sombra e tipografia como tokens, com contraste testado.
- `frontend-motion-system`: regras e primitivas de movimento com alternativa estática obrigatória.
- `frontend-page-coverage`: o que muda em cada página do pedido.
- `public-status-page`: latência e integrações em `/status` sem expor dados internos.

### Modified Capabilities
- Nenhuma em `openspec/specs/`. `frontend-accessible-motion` continua valendo, e esta change só a detalha.
  `frontend-design-tokens` e `neon-premium-ui` só existem como delta de changes ainda não arquivadas. Por isso esta
  change usa capabilities novas em vez de `MODIFIED`.

## Impact

- **Regras e specs afetadas:** `CLAUDE.md` ("Every claim ... labeled Exemplo"), `packages/frontend/CLAUDE.md` (tokens
  semânticos), `docs/FRONTEND_UI.md` (seções "Minimalismo e Magic UI" e "Marca"), `landing-conversion` ("Conteúdo sem
  alegações não comprovadas", "Ofertas de exemplo rotuladas"), `site-light-performance` ("Uma só fonte web",
  orçamento de JS), `site-minimalist-design` (tetos, que continuam valendo), `frontend-accessible-motion`.
- **Código (fase 2):** `packages/frontend/src/app/globals.css`, `src/lib/motion.ts` (+ teste), novos
  `src/components/ui/reveal.tsx`, `stagger.tsx` e `parallax.tsx`, os componentes das páginas da tabela D5,
  `src/app/status/page.tsx`, `src/components/status/*` e `messages/*.json` (7 idiomas).
- **Backend:** só o contrato de integrações em `/status` (D6), numa change própria. Esta change não muda o backend.
- **Dependências:** nenhuma nova. `lucide-animated` não é adicionado sem decisão humana (Perguntas abertas).
- **Fora de escopo:** trocar a fonte, adicionar a Guardian, a nova página de preços, o medidor de consumo (fica em
  `add-product-analytics-and-usage`), segurança (fica em `harden-frontend-session-state`) e apagar
  `src/design-system/` (fica em `clarify-design-system-boundary`).

## Plano de testes

- Unidade (Jest): `globals-contrast.test.ts` com todos os pares da spec `frontend-neon-tokens`. `motion.test.tsx`
  mostra que cada primitiva fica estática com movimento reduzido e no SSR. Teste de `/status` para a latência e para o
  bloco de integrações ausente ou presente. `minimal-ui-source.test.ts` continua passando.
- Acessibilidade: `screens.a11y.test.tsx` (axe) para cada página tocada, e `scripts/a11y-audit.js` no navegador em
  320/768/1440 px, claro e escuro, `ar` (RTL) e toque, seguindo `docs/FRONTEND_UI.md`.
- Performance: Lighthouse mobile da Landing não piora em relação à linha de base de `redesign-site-shadcn-style`
  (LCP e CLS). O elemento LCP nunca começa com `opacity: 0`.
- Manual: Home, Docs, Blog, Dashboard, Login, Cadastro, Perfil, Produtos e Status com "reduzir movimento" ligado e
  desligado.

## Perguntas abertas (decisão humana)

1. **Cor:** `#00FF88` (recomendada) ou `#39FF14`? As duas têm o mesmo contraste. A diferença está em D1.
2. **Texto `#E2E8F0`** (cinza azulado) no escuro, com o resto da paleta neutra: adotar só no `--foreground` ou também
   tingir `--muted-foreground`?
3. **Lucide Animated:** o pacote não está instalado. Adicioná-lo é uma decisão humana porque toca `package.json` e
   `yarn.lock`. A alternativa sem dependência já existe: `AnimatedIcon` com `lucide-react` + `motion`, e é o padrão
   desta change.
4. **Integrações em `/status`:** o backend vai publicar o estado das integrações (contrato D6)? Se não publicar, o bloco
   não aparece.
5. **Latência por componente** (`database`, `redis`) no `/status` público: expor em faixas arredondadas ou não expor?
