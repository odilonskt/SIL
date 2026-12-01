# Server Actions, variáveis de ambiente, next/image e upgrade para o 16

Fontes (lidas em 2026-11-30; lastUpdated 2026-10-15, 2026-08-25, 2026-11-18):
- https://nextjs.org/docs/app/getting-started/mutating-data
- https://nextjs.org/docs/app/guides/environment-variables
- https://nextjs.org/docs/app/api-reference/components/image
- https://nextjs.org/docs/app/guides/upgrading/version-16 (descreve explicitamente o Next 16)

## Server Functions / Actions
- Função async com `'use server'` no topo da função ou do arquivo (todos os exports). Action = Server Function usada com `startTransition`, via `<form action>` ou `<button formAction>`.
- Usam POST, só ele as invoca. Alcançáveis por POST direto: verifique autenticação e autorização DENTRO de cada uma (e o dono do recurso antes de deletar).
- Em Client Components não se define, só se importa de arquivo `'use server'` ou recebe por prop.
- Form recebe `FormData`. Pending: `useActionState` devolve `[state, action, pending]`. Erros esperados: retorno, não throw.
- O cliente despacha uma por vez (sequencial); para paralelo use Server Components ou uma só função.
- Após mutar: `revalidatePath`/`revalidateTag`/`updateTag`/`refresh` (ver cache-e-revalidacao.md); `redirect` lança exceção de controle, então revalide ANTES dele.

## Variáveis de ambiente
- `.env*` carregam em `process.env`; com `src/`, os `.env` ficam na raiz do projeto.
- Ordem de busca: `process.env`, `.env.$(NODE_ENV).local`, `.env.local` (não lido em `test`), `.env.$(NODE_ENV)`, `.env`. NODE_ENV: development, production, test.
- `NEXT_PUBLIC_` é inlined no JS do cliente em `next build`; depois o valor fica congelado (mesma imagem Docker em outro ambiente não muda). `process.env[nome]` dinâmico e `const env = process.env` não são inlined.
- Valor em runtime no servidor: `await connection()` (ou outra API de runtime) antes de ler `process.env`.
- `@next/env` `loadEnvConfig(process.cwd())` para fora do runtime (ORM, testes). `$VAR` expande; `\$` escapa.
- `serverRuntimeConfig`/`publicRuntimeConfig` foram removidos no 16: use env vars.

## next/image
- Obrigatórios: `src` e `alt` (`alt=""` se decorativa). `width`+`height` obrigatórios, exceto import estático ou `fill`.
- `fill`: pai com `position` relative/fixed/absolute; use `sizes` (sem ele, assume 100vw).
- Externa: `images.remotePatterns` (URL ou objeto; `*` um segmento, `**` vários); fora do padrão responde 400. `images.domains` deprecado.
- 16.0.0: `priority` deprecado (use `preload` para LCP conhecido, ou `loading="eager"`); `qualities` padrão `[75]` (quality fora da lista é ajustada ao valor mais próximo; `q` inválido direto em /_next/image dá 400); `minimumCacheTTL` padrão 4h; `imageSizes` sem o 16; `maximumRedirects` padrão 3; IP local bloqueado (`dangerouslyAllowLocalIP`).
- Local com query string exige `images.localPatterns[].search`. `next/legacy/image` deprecado.

## Upgrade para o 16 (resumo)
- Node 20.9+, TypeScript 5.1+, Chrome/Edge/Firefox 111+, Safari 16.4+. React 19.2.
- Turbopack é o padrão em dev e build; `webpack` customizado quebra o `next build` (use `--webpack` ou migre). `experimental.turbopack` virou `turbopack`.
- Codemod: `npx @next/codemod@canary upgrade latest`; rode também `npx @next/codemod@canary next-async-request-api .` se sobrou acesso síncrono.
- Removidos/mudados: acesso síncrono a params/searchParams/cookies()/headers()/draftMode(); `middleware` vira `proxy`; `next lint` removido; AMP removido; `revalidateTag` com 2 args; slots de parallel routes exigem `default.js`; `opengraph-image`/`icon` recebem `params` e `id` como Promise; `sitemap` recebe `id` como Promise; scroll-behavior não é mais sobrescrito (`data-scroll-behavior="smooth"` no `<html>` restaura o antigo).
- `next dev` escreve em `.next/dev` (dev e build podem rodar juntos).

Não verificado: se o projeto já passou por todos esses itens (nada foi checado no código); opções de `images` além do que a página de referência e o guia dizem; /docs/app/guides/server-actions e /docs/app/guides/data-security não foram lidas.
