# Proposal

## Why

O produto já usa verde neon como `--primary` (`globals.css`), mas só como preenchimento chapado: não há brilho,
gradiente de destaque nem estados de sucesso/aviso como token. Além disso, rotas públicas ficam fora da marca
(`/docs` com texto "SIL" e paleta do fumadocs; `/blog/[slug]` e `/status` sem header, footer nem logo; login e
cadastro sem logo), e o app não tem `not-found`, `error` nem `loading` globais.

A spec `site-minimalist-design` (change `redesign-site-shadcn-style`) proíbe gradiente, sombra, blur, escala no hover
e magicui no herói na Landing, na visão geral do dashboard, no shell e em cupons. Isso conflita com o pedido atual de
uma interface premium com destaque neon. Esta change **substitui** essas proibições; o restante do minimalismo
(≤ 7 seções, sem cor literal com número, sem hex, ≤ 6 tamanhos de texto) continua valendo.

## What Changes

- **Tokens** em `globals.css` (única fonte): `--success`, `--warning` (claro e escuro) e utilitários `glow-primary`
  e `gradient-primary-soft`, usados pontualmente.
- **Guarda `minimal-ui-source.test.ts`**: deixa de proibir gradiente, sombra, blur e escala; sobe o teto de módulos
  magicui da Landing e libera o herói. Mantém hex, cor com número, peso pesado, valor arbitrário e os tetos de seção.
- **Marca**: `BrandLogo` em login/cadastro (`AuthShell`), docs (título do nav), `/blog/[slug]` e `/status`.
- **Shell público** em `/blog/[slug]` e `/status*` (SiteHeader + SiteFooter) e `id` nos `<main>` das páginas cujo
  skip link aponta para `#conteudo-principal`.
- **Estados globais**: `not-found.tsx`, `error.tsx`, `loading.tsx`; variantes `success` e `warning` em `Alert` e
  `Badge`; `/status` ganha estado de carregamento inicial (hoje mostra um falso aviso âmbar antes da 1ª resposta).
- **Cores literais** (`emerald-*`, `amber-*`, `red-*`) trocadas pelos tokens novos.

Fora desta change (PRs próprias): toasts e mapeamento central 401/403/404/429/5xx em `lib/api.ts`, segurança do
front (seção 13 do pedido) e analytics de consumo (seção 12; exige backend e migrations).

## Impact

Só `packages/frontend` e `openspec/`. Nenhuma regra de negócio, rota de API ou migration muda.
