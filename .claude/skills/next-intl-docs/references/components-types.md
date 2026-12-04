# Server/Client, renderização estática, tipos e RTL (next-intl)

Fontes (next-intl.dev, lidas em 2026-11-30):
- https://next-intl.dev/docs/environments/server-client-components
- https://next-intl.dev/docs/routing/setup (static rendering, setRequestLocale)
- https://next-intl.dev/docs/workflows/typescript
- https://next-intl.dev/docs/usage/messages (seção RTL)
- https://next-intl.dev/docs/usage/configuration (NextIntlClientProvider)

Versão: nenhuma página rotula v3/v4 no texto. A de TypeScript documenta só `AppConfig` (nunca cita `IntlMessages`). Não existe página própria de RTL (https://next-intl.dev/docs/routing/rtl deu 404).

## Server vs Client
- Componente async: sem hooks; use `getTranslations, getFormatter, getNow, getTimeZone, getMessages, getLocale` de `next-intl/server`.
- Componente não-async "compartilhado": pode usar `useTranslations`; roda no servidor ou no client conforme onde é importado.
- Hook de tradução em Client Component exige `NextIntlClientProvider` acima; sem ele vem o erro de contexto ausente. Alternativa: manter o componente no servidor e passá-lo por `children`.
- Por padrão o provider manda todas as mensagens ao client (ok para muitos apps). Para reduzir: `messages={null}` no layout e providers com subconjuntos nas seções.
- Ordem de preferência da doc: (1) passar textos traduzidos como props/children do servidor; (2) mover estado dinâmico para o servidor; (3) provider só nos componentes que precisam; (4) todas as mensagens.
- Mensagens no provider vão para o HTML e podem pesar em TBT/INP; "Always measure before you optimize".
- Provider renderizado por Server Component herda `locale, messages, now, timeZone, formats`; props de providers aninhados substituem, não mesclam. `onError`/`getMessageFallback` não herdam.

## Renderização estática
- Com `next/root-params` (recomendado): rotas elegíveis a estático automaticamente; adicione `generateStaticParams` retornando `routing.locales.map((locale) => ({locale}))`.
- `setRequestLocale` é legado: valide com `hasLocale`, chame em TODO layout e página que deve ser estática e antes de qualquer função do next-intl. Sem ele, `useTranslations` em Server Component vira renderização dinâmica.

## TypeScript (AppConfig)
- `declare module 'next-intl'` com `interface AppConfig {Locale; Messages; Formats}`; a doc usa arquivo `global.ts`. A interface deve se chamar `AppConfig` e o arquivo deve estar no `tsconfig.json`; pode precisar reiniciar o editor.
- `Messages: typeof messages` (JSON do locale padrão) faz chave inexistente falhar na checagem.
- `Locale` derivado do routing tipa `useLocale()` e a prop `locale` do `Link`.
- Tipar argumentos: `allowArbitraryExtensions` + `experimental.createMessagesDeclaration` (gera `messages/en.d.json.ts`); recurso experimental.

## RTL
- A doc diz que RTL exige o atributo `dir`, espelhar layout (ex. propriedades lógicas de CSS) e espelhar elementos (ex. ícones); só traduzir não basta.

Não verificado: como obter o valor de `dir` a partir do locale (a doc lida não mostra); se o projeto usa AppConfig ou o formato antigo; versão mínima do next-intl que traz `next/root-params`.
