# Proposal

## Why

Hoje, quando uma tela quebra ao renderizar ou o endereço não existe, o usuário cai na tela de erro padrão do Next: em
inglês, sem botão de tentar de novo e sem caminho de volta. Nada indica que uma rota está carregando durante a
navegação. Quem sente: qualquer usuário, nos 7 idiomas (`ar`, `en`, `es`, `ja`, `ko`, `pt`, `zh`; `ar` é RTL), e mais
ainda o das áreas autenticadas, onde o menu (`Header` ou barra lateral) fica dentro de cada página e some junto com a
página que falhou.

Levantamento (`Glob` em `packages/frontend/src`, em 2026-10-28):

- Não existe nenhum `error.tsx`, `global-error.tsx`, `not-found.tsx` nem `loading.tsx` em `src/app`, em nenhuma
  profundidade. Há **32** arquivos `page.tsx` em `src/app`.
- Next instalado: **16.3.5** (`node_modules/next/package.json`; `package.json` do frontend declara `^16.1.0`).
- Traduções: `next-intl` 4.14.5. `src/i18n/request.ts` resolve o idioma (cookie `NEXT_LOCALE`, depois
  `Accept-Language`, depois `pt`) e importa `messages/<idioma>.json`; `app/layout.tsx` envolve tudo em
  `NextIntlClientProvider` e usa `getLocaleDirection` para o `dir` do `<html>`. Os JSONs hoje só têm os namespaces da
  landing (`Nav`, `Hero`, ..., `Status`): não há chave de erro, "não encontrado" nem carregamento.
- `lib/errors.ts` (`getApiErrorMessage`) devolve o `message` que o servidor mandou; `lib/api.ts` é uma instância
  axios com interceptor de 401 e não expõe erro tipado. As fronteiras novas não podem usar nenhum dos dois para texto
  de tela.

## What Changes

- **`app/error.tsx`** (Client Component): mensagem traduzida (namespace novo `RouteError`), botão "Tentar novamente"
  ligado a `reset`, link para o início e para o painel (a página que falhou leva o menu embora). Nunca mostra
  `error.message` nem `error.stack`.
- **`app/global-error.tsx`** (Client Component, com `<html>` e `<body>` próprios): mesma mensagem e botão, para falha
  no layout raiz ou nos provedores. Como ali não há `NextIntlClientProvider`, resolve o idioma sozinho (cookie
  `NEXT_LOCALE`, depois `navigator.language`, depois `pt`) e carrega só o JSON desse idioma; tem texto de reserva
  embutido (idioma padrão) para o primeiro quadro e para falha do carregamento. Detalhes em `design.md`.
- **`app/not-found.tsx`** traduzido (namespace `NotFound`), com links para o início e para o painel.
- **`loading.tsx`** com esqueleto (`ui/skeleton`) em `dashboard`, `products`, `affiliate-links`, `automations` e
  `reports`, reproduzindo o contêiner e o menu da página (`DashboardShell` no dashboard; `Header` + `main.container`
  nas outras quatro) para não haver salto de layout; rótulo acessível traduzido (namespace `Loading`).
- **Acessibilidade e tema**: região de erro com `role="alert"`, foco no título/botão operável só por teclado, classes
  lógicas (`ms-`, `text-start`) para RTL e tokens semânticos de `globals.css` para tema escuro.
- **Chaves de tradução**: 3 namespaces novos (`RouteError`, `NotFound`, `Loading`) nos 7 arquivos `messages/*.json`
  no mesmo PR, com as mesmas chaves em todos (não quebra a paridade da #150).
- **Testes de componente** para `error`, `global-error`, `not-found` e `loading`, mais um teste de paridade das chaves
  novas nos 7 idiomas.
- **Fora de escopo**: camada de dados única, estados de carregamento dos dados, atualização otimista e prefetch
  (#142); a paridade geral de chaves, formatação por idioma e RTL do app inteiro (#150, que continua dona da checagem
  de todas as chaves); reportar o erro a um serviço de terceiros (depende de consentimento, #228; por padrão não
  reporta); `error.tsx` por segmento (`admin`, `staff`); páginas públicas e `admin`/`staff` sem `loading.tsx`; trocar
  o `Suspense` ad hoc de `products/page.tsx`; redesenho visual (`redesign-site-shadcn-style`).

## Capabilities

### New Capabilities

- `frontend-route-error-boundaries`: fronteiras de erro, "não encontrado" e carregamento de rota do frontend:
  traduzidas, acessíveis, sem vazar mensagem do servidor.

### Modified Capabilities

Nenhuma. `frontend-accessible-motion` (estado de carregamento visível) é complementada, não alterada.

## Impact

- Código novo em `packages/frontend/src/app/`: `error.tsx`, `global-error.tsx`, `not-found.tsx` e
  `{dashboard,products,affiliate-links,automations,reports}/loading.tsx`, mais testes colocados ao lado.
- `packages/frontend/messages/{ar,en,es,ja,ko,pt,zh}.json`: 3 namespaces novos.
- Sem mudança de backend, banco, variável de ambiente ou dependência.
- Sobreposição com changes abertas (nenhuma é editada aqui):
  - `rename-misplaced-frontend-components`: move `components/Header/page.tsx` para `components/layout/app-header.tsx`
    (`Header` vira `AppHeader`); os 4 `loading.tsx` com `Header` usam o caminho que existir no momento da execução.
  - `redesign-site-shadcn-style`: muda tokens e `ui/` (botão deixa de ser pílula); as fronteiras só consomem `Button`,
    `Skeleton` e tokens, então herdam o visual novo sem retrabalho.
  - `split-large-frontend-components` e `clarify-design-system-boundary`: sem arquivos em comum.
  - `harden-frontend-headers-and-csp`: `global-error` não pode usar script nem estilo inline.
