# getRequestConfig e mensagens (next-intl)

Fontes (next-intl.dev, lidas em 2026-11-30):
- https://next-intl.dev/docs/usage/configuration
- https://next-intl.dev/docs/usage/messages

Versão: nenhuma das duas páginas rotula v3/v4 no texto. A página de configuração cita `next/root-params` (Next recente) e chama `requestLocale` de legado. Ver `routing.md` para o critério "v4 por inferência".

## getRequestConfig (src/i18n/request.ts)
- Config só para código de servidor (Server Components, Server Actions). Roda uma vez por request, cacheado com `cache` do React.
- Pode devolver `locale, messages, timeZone, now, formats, onError, getMessageFallback`.
- Pode chamar `cookies()` e `headers()` porque roda durante o render.
- `requestLocale` (lê o segmento `[locale]`): "considered legacy and is no longer recommended"; pode ser `undefined` fora de `[locale]`; valores inválidos devem virar um locale válido ou `notFound()`.
- Locale é tag IETF BCP 47 (`en-US`). `useLocale`/`getLocale` devolvem o locale.

## Carregar mensagens
- Recomendado: um JSON por locale no repositório (`messages/en.json`), carregado com `import()` dinâmico.
- Dá para dividir em vários arquivos e juntar com spread, ou mesclar o locale padrão como fallback.
- `useMessages`/`getMessages` leem; dá para passar só um subconjunto ao provider (ex. `pick`).

## useTranslations / getTranslations
- `useTranslations('Ns')` devolve `t`; sem namespace, use caminho completo `t('About.title')`. Namespace aninhado: `useTranslations('auth.SignUp')` + `t('form.submit')`.
- Em componente async use `getTranslations` de `next-intl/server`.
- Uso fora de componentes: Server Actions, Metadata e Route Handlers (para metadata estática passe `locale` ao `getTranslations({locale, namespace})`).
- Chaves de namespace NÃO podem ter ponto (ponto = aninhamento).
- Nomes de interpolação e valores de select: só alfanuméricos e `_` (sem hífen; mapear `en-GB` para `en_GB`).
- A doc recomenda IDs como chaves; chaves legíveis são possíveis, mas não aconselhadas.
- `t.has('chave')` diz se existe no locale atual.
- Arrays: mapeie chaves num array dentro do componente; para quantidade variável use `useMessages()` + `Object.keys`.

## Mensagem faltando e fallback
- Padrão: erro no console e renderiza `${namespace}.${key}`.
- `onError` pode ramificar em `IntlErrorCode.MISSING_MESSAGE`; `getMessageFallback({namespace, key, error})` devolve o texto.
- Para locale de fallback a doc recomenda mesclar mensagens do locale padrão em `getRequestConfig`, em vez de usar `getMessageFallback`.
- `onError` e `getMessageFallback` não são herdados no client (funções não serializam): defina-os num wrapper `'use client'` dentro do provider.

## Time zone, now, formats (config global)
- `timeZone` padrão = fuso do runtime do servidor. Defina no config ou no `NextIntlClientProvider`; nomes do banco tz.
- `now` fixa a referência para tempos relativos (útil em testes).
- `formats` globais: `dateTime, number, list, displayName`; ficam disponíveis por nome.

Não verificado: se o projeto define `timeZone`/`now` no `request.ts` (não li o código); regra de fallback entre os 7 idiomas (a doc só descreve o mecanismo).
