# Roteamento, proxy e navegação (next-intl)

Fontes (next-intl.dev, lidas em 2026-11-30):
- https://next-intl.dev/docs/getting-started/app-router/with-i18n-routing
- https://next-intl.dev/docs/getting-started/app-router/without-i18n-routing
- https://next-intl.dev/docs/routing/setup
- https://next-intl.dev/docs/routing/configuration
- https://next-intl.dev/docs/routing/middleware
- https://next-intl.dev/docs/routing/navigation

Versão: nenhuma página rotula v3/v4 no texto (só um seletor no rodapé). next-intl.dev não mostra o aviso "v3 docs"; v3.next-intl.dev mostra. Tratar como v4 por isso (inferência).

## Setup com roteamento por locale
- `src/i18n/routing.ts`: `defineRouting({locales, defaultLocale})`.
- `src/proxy.ts`: `export default createMiddleware(routing)` de `next-intl/middleware` + `config.matcher`. "proxy.ts was called middleware.ts up until Next.js 16".
- `src/i18n/navigation.ts`: `createNavigation(routing)` exporta `Link, redirect, usePathname, useRouter, getPathname`.
- `src/i18n/request.ts`: `getRequestConfig`; lê o locale de `next/root-params`, valida com `hasLocale`, `notFound()` se inválido. `next/root-params` vem ligado no Next 16.3+; antes exige `experimental.rootParams`.
- Todas as páginas e layouts ficam em `src/app/[locale]/`.
- Matcher da doc: `'/((?!api|trpc|_next|_vercel|.*\\..*).*)'`. Rota com ponto (`/users/jane.doe`) precisa de entrada extra; entradas somam com OU.

## Sem roteamento por locale
- Sem `[locale]` e sem proxy; `request.ts` define o locale. Exemplo da doc: cookie `locale` lido com `cookies()` de `next/headers`, fallback `'en'`.
- Trocar o idioma = mudar a fonte de onde o locale é lido (a doc não traz um procedimento de troca).

## defineRouting (configuration)
- `localePrefix`: padrão `'always'`. `'as-needed'`: padrão sem prefixo, `/en/about` redireciona para `/about`; matcher precisa pegar caminhos sem prefixo. `'never'`: sem prefixo na URL, alternate links desligados.
- `localeDetection: false` desliga accept-language E cookie; só prefixo e domínio decidem.
- `localeCookie`: padrão `NEXT_LOCALE`, `sameSite: lax`, cookie de sessão (sem maxAge). Aceita `{name, maxAge}` ou `false`.
- `alternateLinks`: ligado por padrão (header `link` com hreflang e x-default).
- `pathnames` mapeia rota interna para caminhos localizados; `domains` é lista de `{domain, defaultLocale, locales}`.
- `basePath` e `trailingSlash` do next.config são lidos; com `basePath` o matcher trata a raiz `/`.

## Ordem de negociação do proxy (prefixo, padrão)
1. prefixo no caminho; 2. cookie; 3. header accept-language ("best fit" de @formatjs/intl-localematcher); 4. `defaultLocale`. Visitar rota com prefixo atualiza o cookie.
- Com `output: 'export'` nenhum proxy roda (exige prefixo e renderização estática).

## Navegação
- `Link` com prop `locale`: href sempre leva prefixo e o link NÃO é prefetchado.
- `redirect({href, locale})`: `locale` é obrigatório sempre. `forcePrefix: true` força prefixo. Escreva `return redirect(...)` para o TypeScript estreitar tipos.
- `usePathname()` devolve o caminho sem prefixo (com `pathnames`, o template interno).
- Trocar idioma da página atual: `router.replace(pathname, {locale})` com `useRouter`.
- `getPathname({locale, href})` serve para sitemap e hreflang/canonical.

Não verificado: se o layout do exemplo de roteamento exige `NextIntlClientProvider` (a página setup diz que não cobre); como definir `lang`/`dir` no `<html>`; como o proxy do projeto (`src/proxy.ts`) está de fato configurado.
