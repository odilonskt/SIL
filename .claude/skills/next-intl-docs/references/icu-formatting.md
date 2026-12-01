# ICU, rich text e formatação (next-intl)

Fontes (next-intl.dev, lidas em 2026-11-30):
- https://next-intl.dev/docs/usage/messages (ICU, plural, select, rich text)
- https://next-intl.dev/docs/usage/dates-times
- https://next-intl.dev/docs/usage/numbers
- https://next-intl.dev/docs/usage/configuration (formats, timeZone)

Falhou: https://next-intl.dev/docs/usage/plurals (HTTP 404). Plural está na página de messages.
Versão: nenhuma página rotula v3/v4 no texto; ver `routing.md` para o critério.

## Sintaxe ICU (messages)
- Interpolação: `"Hello {name}!"` com `t('message', {name: 'Jane'})`.
- Plural: `{count, plural, =0 {...} =1 {...} other {# followers}}`. `=valor` casa número exato; `#` formata o número. Categorias: `zero, one, two, few, many, other`, escolhidas por `Intl.PluralRules` (por isso cada idioma pode precisar de categorias diferentes; a doc não lista quais por idioma).
- Ordinal: `{year, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}`.
- Select: `{gender, select, female {...} other {...}}`; `other` é obrigatório.
- Escape: chaves entre aspas simples, `'{name}'`.

## Rich text
- `t.rich('msg', {link: (chunks) => <a href="/x">{chunks}</a>})`; tags podem aninhar.
- Tag self-closing ainda precisa de fechamento na mensagem: `<br></br>`.
- Atributos (href etc.) ficam na chamada, não na mensagem.
- `t.markup` devolve string; `t.raw` devolve o valor sem parse (com `dangerouslySetInnerHTML` é preciso sanitizar por causa de XSS).
- Tags compartilhadas: componente wrapper e merge com spread.

## Datas e horas
- `const format = useFormatter()`; `format.dateTime(date, opcoes)` com opções de `Intl.DateTimeFormat`; formato global por nome: `format.dateTime(date, 'short', {year: 'numeric'})`.
- `format.relativeTime(date, {now, unit})` arredonda (126 min vira "2 hours ago").
- `useNow({updateInterval})` em vez de `new Date()` no componente.
- `format.dateTimeRange(a, b, opcoes)`.
- Em mensagens: `{orderDate, date, medium}` (full, long, medium, short) ou esqueleto `{orderDate, date, ::yyyyMMMd}`.
- Guarde datas como ISO 8601 completo e passe pelo construtor `Date`.
- Fuso: o padrão é o do servidor; defina `timeZone` (ver `config-messages.md`).

## Números
- `format.number(499.9, {style: 'currency', currency: 'USD'})`; formato global por nome com override: `format.number(499.9, 'price', {currency: 'USD'})`.
- Em mensagens: `{value, number}`, `{value, number, percent}`, `{value, number, ::.##}`. Prontos de fábrica: `currency` e `percent`.
- Moeda em mensagem: defina o formato nomeado em `t()` ou nos formats globais (ex. `{price, number, currency}` precisa de `number: {currency: {...}}`).
- Separador decimal, agrupamento e posição do símbolo variam por locale.

Não verificado: comportamento de hidratação/fuso entre servidor e client (a página de datas não cobre; remete ao Learn); formatação de listas, `unit` e `compact` (páginas lidas não mostram); quais categorias de plural cada um dos 7 idiomas usa.
