---
name: next-intl-docs
description: Índice da documentação oficial do next-intl (v4, Next 16, App Router, src/proxy.ts) com armadilhas e URLs. Use ao criar texto novo em tela, adicionar chave em messages/*.json, usar useTranslations/getTranslations, plural ou rich text, formatar data, moeda ou fuso, trocar idioma, mexer no proxy.ts do next-intl ou em RTL (árabe).
---

# next-intl: índice da documentação oficial

Base: https://next-intl.dev/docs (lida em 2026-11-30). As páginas não rotulam v3/v4 no texto;
next-intl.dev não mostra o aviso "v3 docs" (v3.next-intl.dev mostra), então tratamos como v4 (inferência).
Projeto: next-intl ^4.15, Next 16, 7 idiomas em `packages/frontend/messages/{pt,en,es,ja,ko,zh,ar}.json`.

## Regra do projeto (não é da doc)
Toda chave nova entra nos 7 arquivos, com a mesma estrutura. A doc não impõe isso; é regra nossa.

## Tarefa -> referência
| Tarefa | Arquivo |
|---|---|
| Rota, prefixo de locale, cookie, proxy.ts, Link/redirect/usePathname | references/routing.md |
| request.ts, carregar mensagens, namespaces, chave faltando, fallback | references/config-messages.md |
| Plural, select, rich text, data, número, moeda, fuso | references/icu-formatting.md |
| Server vs Client, NextIntlClientProvider, estático, tipos, RTL | references/components-types.md |

## 10 armadilhas (fato da doc)
1. `proxy.ts` se chamava `middleware.ts` até o Next 16; exemplo em `src/proxy.ts`. https://next-intl.dev/docs/routing/middleware
2. O matcher da doc exclui caminhos com ponto; `/users/jane.doe` precisa de entrada extra. https://next-intl.dev/docs/routing/middleware
3. `redirect` do next-intl exige `locale` sempre, mesmo o atual. https://next-intl.dev/docs/routing/navigation
4. `Link` com prop `locale` sempre leva prefixo e não faz prefetch. https://next-intl.dev/docs/routing/navigation
5. `localeDetection: false` desliga accept-language e cookie; `NEXT_LOCALE` é cookie de sessão por padrão. https://next-intl.dev/docs/routing/configuration
6. Componente async não usa hooks: use `getTranslations`; hook em Client Component sem `NextIntlClientProvider` dá erro de contexto. https://next-intl.dev/docs/environments/server-client-components
7. Chave faltando: erro no console e renderiza `namespace.chave`. `onError`/`getMessageFallback` não cruzam para o client (wrapper `'use client'`). https://next-intl.dev/docs/usage/configuration
8. Namespace sem ponto na chave; variáveis e valores de select só alfanuméricos ou `_`; `select` exige `other`. https://next-intl.dev/docs/usage/messages
9. `timeZone` padrão é o do servidor; defina no `getRequestConfig` ou no provider. https://next-intl.dev/docs/usage/configuration
10. RTL: só traduzir não basta; precisa de `dir`, layout e ícones espelhados. https://next-intl.dev/docs/usage/messages

Também: `setRequestLocale` e `requestLocale` são legado; o recomendado é `next/root-params` (Next 16.3+, antes `experimental.rootParams`). https://next-intl.dev/docs/routing/setup

## No SIL (conferido em `packages/frontend`, 2026-11-30)
- **Sem rota com prefixo de idioma**: não há `defineRouting` nem middleware do next-intl. Use a doc "sem i18n routing", não a de `[locale]`.
- Idioma: cookie `NEXT_LOCALE`, depois `Accept-Language`, depois `pt` (`src/i18n/request.ts`). O `src/proxy.ts` só grava o cookie a partir do país (`country-locale.ts`).
- Idiomas e direção em `src/i18n/config.ts` (`getLocaleDirection`: só `ar` é RTL); `<html lang dir>` e `NextIntlClientProvider` ficam no layout raiz.
- `messages.test.ts` (cobre os 7 idiomas) e `messages.placeholders.test.ts` quebram se uma chave faltar ou os placeholders divergirem.

## Como usar
Leia só o arquivo da tarefa. Cada um termina com "Não verificado"; não trate essa linha como fato.
Falhou na leitura: https://next-intl.dev/docs/usage/plurals (404; plural está em usage/messages) e /docs/routing/rtl (404; não há página de RTL).
