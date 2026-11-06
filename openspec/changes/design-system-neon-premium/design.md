## Context

Next 16 (App Router), React 19, Tailwind 4 (`@theme` em `globals.css`), `motion` 13 e `lucide-react` já estão instalados.
`useMotionPreferences()` (`lib/motion.ts`) só considera o movimento reduzido depois que o componente monta, para evitar
divergência de hidratação. As primitivas novas seguem o mesmo padrão do `BlurFade`: o conteúdo é renderizado visível
no servidor e, depois de hidratar, só se esconde o que está abaixo da janela.

## Decisions

### D1. Neon `#00FF88` (recomendado; decisão humana)
- O contraste é praticamente igual (14,76:1 contra 14,60:1 sobre `#0A0A0A`). Ele não decide a escolha.
- A favor de `#00FF88`: croma OKLCH menor (0,228 contra 0,286). Ele fica dentro do sRGB sem recorte e vibra menos sobre
  o preto em telas P3. A matiz (152°) fica mais longe do `--warning` (80°), o que evita o "verde-limão que parece aviso"
  de `#39FF14` (141°).
- Contra: `#00FF88` fica quase na mesma matiz do `--success` do escuro (`oklch(0.8 0.2 150)`). A regra que já vale fica
  obrigatória: estado nunca é transmitido só pela cor (sempre ícone + texto, como `/status` já faz).
- Tema claro: o neon é só fundo, borda ou glow, sempre com `--primary-foreground` escuro (14,8:1). Texto e ícone de destaque
  usam `--primary-strong` (`#00753F` ≈ `oklch(0.494 0.124 154)`): 5,81:1 sobre o branco e 5,33:1 sobre `--muted`.
- Se o humano escolher `#39FF14`, só mudam os valores. A spec continua valendo.

### D2. Texto `#E2E8F0` só no `--foreground` do escuro
16,06:1 sobre `#0A0A0A` e 14,5:1 sobre `--card` escuro. `--muted-foreground` escuro continua `oklch(0.708 0 0)`
(7,66:1). O tema claro não muda.

### D3. Tipografia e sombra
- Continua uma só fonte web (Inter, `site-light-performance`). `--font-mono` passa a usar a pilha do sistema
  (`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`), sem baixar fonte.
- Escala nomeada com os degraus do Tailwind que já existem: `display` (`text-5xl`/`sm:text-6xl`), `h1` (`text-4xl`), `h2`
  (`text-3xl`), `h3` (`text-xl`), `body` (`text-base`), `small` (`text-sm`). Pesos 400/500/600, `tracking-tight` nos
  títulos. O teto de 6 tamanhos na Landing continua.
- Sombras: `--shadow-card` (repouso), `--shadow-raised` (hover/elevado) e `glow-primary` (já existe, só para destaque).
  No máximo um `glow-primary` por viewport.

### D4. Movimento: valores
| Uso | Duração | Deslocamento | Observação |
|---|---|---|---|
| Microinteração (hover, foco, pressionar) | `fast` 150 ms | `translateY` ≤ 2 px, `scale` ≤ 1,02 | Nunca no anel de foco |
| Entrada (herói, cartão de auth) | `slow` 400 ms | ≤ 16 px | Só uma vez por navegação. O elemento LCP não começa invisível |
| Revelação na rolagem | `slow` 400 ms | ≤ 16 px | `once: true`, só abaixo da dobra |
| Stagger | passo 60 ms | — | No máximo 6 itens animados por grupo (≤ 360 ms de atraso total). Os itens seguintes aparecem sem atraso |
| Parallax | contínuo | ≤ 24 px | Só em camada decorativa `aria-hidden`, desligado abaixo de `md` e em ponteiro grosseiro |

Só `transform` e `opacity` são animados (nada de `width`, `height` nem `top`). Dados de dashboard, valores numéricos e
listas que mudam por filtro ou paginação **não** recebem animação de entrada (regra já existente para os blocos de dados).

### D5. Cobertura por página (o que existe hoje e o que muda)

| Página | Hoje (verificado) | Muda nesta change |
|---|---|---|
| Home `/` | 6 seções. O herói tem `gradient-primary-soft` e `BrandLogo variant="icon"` de 32 px num selo `glow-primary`. Tem `BlurFade`, `HomeJsonLd` e `BackToTopButton` | `BrandLogo variant="horizontal"` em destaque no herói (símbolo ≥ 48 px, nome legível) com entrada sem esconder no SSR. Parallax só no fundo decorativo. Stagger nos cartões de recursos. Qualquer número, oferta ou depoimento sem fonte leva "Exemplo" ou sai |
| Docs `/docs` | Fumadocs com `BrandLogo` no nav e `--color-fd-*` mapeados para `--ring`/`--primary` | Tokens de texto e código (D2, D3) e microinteração nos links do nav. Sem animação de entrada no conteúdo |
| Blog `/blog`, `/blog/[slug]` | Lista e artigo com SiteHeader/SiteFooter | Stagger na lista (≤ 6) e microinteração nos cartões. Nenhuma contagem de leitura, visualização ou curtida sem dado real |
| Dashboard `/dashboard` | Até 5 blocos, sem `BlurFade` em dados, `AnalyticsProvider` (`dashboard-completo`) | Só tokens (sombra, texto) e microinteração no menu. Os dados continuam sem animação. O medidor de consumo fica em `add-product-analytics-and-usage` |
| Login / Cadastro | `AuthShell` com `BrandLogo`, formulário acessível (`FRONTEND_UI.md`) | Entrada única do cartão (≤ 400 ms) e foco neon no escuro / `--ring` no claro. Sem "tremer" em erro |
| Perfil `/profile` | `ProfileForm` dentro do `DashboardShell` | Cartões com `--shadow-card` e confirmação de salvamento por `LiveRegion` (`Live.saved`) |
| Produtos `/products` | `ProductsList` com `Suspense` e `Skeleton`, imagens por `safeImageUrl` | Microinteração nos cartões (≤ 2 px). Stagger só na primeira carga, nunca ao filtrar ou paginar. `safeImageUrl` e `referrerPolicy` preservados |
| Status `/status` | Polling de 30 s em `GET /status` (`api`/`database`/`redis` up/down), "Verificando", incidentes e inscrição | Latência do navegador (D6) e bloco de integrações condicionado ao backend (D6). Sem uptime inventado |

### D6. `/status`: o que é seguro expor
- O backend `GET /api/v1/status` (`HealthController.check`, `@Public`, sem throttling, cache de 5 s) devolve só
  `{ status, timestamp, services: { api, database, redis } }` com `up`/`down`, e 503 quando está degradado. Isso é
  seguro e continua assim.
- **Latência:** o frontend mede o tempo de ida e volta de `GET /status` com `performance.now()` e mostra "Latência da
  API medida do seu navegador: ~N ms", arredondado para dezenas. Isso é verdadeiro (mede rede + API, e o cache de 5 s
  faz a medida não ser a do banco). Não é preciso endpoint novo.
- **Nunca expor** em rota pública: hostname, IP, versão, mensagem de erro, tamanho de fila, pool de conexões,
  contagem de usuários ou de posts, nem nome de cliente.
- **Integrações (dependência de backend, change própria):** proposta de contrato
  `GET /api/v1/status/integrations` → `{ checkedAt, items: [{ key: "mercadolivre" | "telegram" | ..., status:
  "operational" | "degraded" | "unknown" }] }`, `@Public` com throttling. O backend deriva o estado de sinais passivos:
  a taxa de erro das chamadas oficiais numa janela, agregada para todos os usuários. Ele nunca sonda com credenciais de
  usuário e nunca expõe números absolutos. Enquanto o endpoint não existir (404), o bloco não é renderizado. Não existe
  estado "operacional" padrão no cliente.

## Risks / Trade-offs
- Mudar `--primary` afeta o app inteiro, inclusive o dashboard. `globals-contrast.test.ts` impede regressão de contraste.
- Parallax e stagger custam CPU em aparelho fraco. Por isso: limite de itens, desligado em toque e abaixo de `md`, só em
  `transform`.
- `#E2E8F0` azulado ao lado de cinzas neutros pode destoar (Pergunta aberta 2).

## Migration Plan
Os tokens entram primeiro (num commit próprio, fácil de reverter), depois as primitivas de movimento e por fim as páginas,
uma por commit. Rollback: reverter o commit da página ou dos tokens. Não há dado, migration nem env.
