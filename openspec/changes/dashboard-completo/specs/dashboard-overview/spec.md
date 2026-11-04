## ADDED Requirements

### Requirement: Uma única busca de analytics por refresh
`dashboard/page.tsx` SHALL montar um único `AnalyticsProvider` que busca os 3 endpoints de analytics uma vez por ciclo
(na montagem e a cada 30 s) e os entrega a `RealTimeStats`, `MarketplaceBreakdown` e `TopProducts` por `useAnalytics()`.
Esses componentes SHALL NOT ter busca própria nem gate `mounted` que renderiza `null`; fora do provider, `useAnalytics()`
SHALL lançar erro; o refresh periódico SHALL NOT voltar a mostrar esqueleto.

#### Scenario: Uma requisição por endpoint na montagem
- **WHEN** o dashboard monta com os três componentes visíveis
- **THEN** cada um dos três endpoints de analytics é chamado exatamente 1 vez (3 chamadas no total, não 9)

#### Scenario: Uma requisição por endpoint por ciclo
- **WHEN** passam 30 s com timers falsos após a montagem
- **THEN** cada endpoint acumula exatamente 2 chamadas e só existe um `setInterval` ativo

#### Scenario: Primeiro render sem null
- **WHEN** o dashboard renderiza pela primeira vez
- **THEN** os três blocos mostram esqueleto (não `null`) até a resposta chegar

#### Scenario: Refresh não pisca
- **WHEN** o ciclo de 30 s dispara com dados já carregados
- **THEN** os números anteriores continuam visíveis enquanto a nova resposta não chega

#### Scenario: Hook fora do provider
- **WHEN** um componente chama `useAnalytics()` sem `AnalyticsProvider`
- **THEN** o hook lança um erro com mensagem clara

### Requirement: Falha de carregamento mostra erro com retry, nunca vazio
`RealTimeStats`, `MarketplaceBreakdown` e `TopProducts` SHALL mostrar `ui/load-error` com "Tentar novamente" quando a busca
falha e SHALL NOT mostrar o texto de estado vazio nesse caso. O retry SHALL refazer a busca única do provider (uma chamada por
endpoint). Carregando, vazio e erro SHALL ser anunciados em `ui/live-region` (renderizada sempre, com o texto trocado). A
mensagem de erro SHALL ser texto fixo traduzido, nunca texto do servidor.

#### Scenario: Erro 500 mostra retry
- **WHEN** `GET /analytics/clicks-by-marketplace` e `GET /analytics/top-products` respondem 500
- **THEN** `MarketplaceBreakdown` e `TopProducts` mostram `role="alert"` e o botão "Tentar novamente", e não mostram "Nenhum clique registrado ainda" nem "Os produtos mais clicados aparecerão aqui"

#### Scenario: Retry recupera
- **WHEN** o usuário clica "Tentar novamente" e as APIs passam a responder 200
- **THEN** cada endpoint recebe exatamente 1 nova chamada, o alerta some e os dados aparecem

#### Scenario: Vazio só com resposta vazia
- **WHEN** as APIs respondem `[]`
- **THEN** aparecem os textos de vazio e nenhum alerta

#### Scenario: Anúncio acessível
- **WHEN** o estado muda de carregando para erro
- **THEN** a `LiveRegion` (`role="status"`) do bloco contém o texto correspondente e o axe não reporta violações (teste com `expectNoA11yViolations`)

### Requirement: Top produtos mostra o nome e não promete período
`TopProducts` SHALL mostrar `name` de cada produto, SHALL NOT mostrar "Produto <8 caracteres do id>" nem o UUID como texto,
e o subtítulo SHALL NOT conter "neste mês" nem outro período, pois a API não filtra por período.

#### Scenario: Nome real na lista
- **WHEN** a API responde `[{ productId: 'p1', name: 'Fone X', clickCount: 9 }]`
- **THEN** a tela mostra "Fone X" com 9 cliques e 100%, e não mostra "Produto p1" nem "ID:"

#### Scenario: Subtítulo sem período
- **WHEN** `TopProducts` renderiza com dados
- **THEN** nenhum texto do bloco contém "neste mês", "this month" ou equivalente nos 7 idiomas

### Requirement: Bloco de automação com pipeline e posts recentes
A visão geral SHALL mostrar o bloco "Automação" (`AutomationSummary`) com os 4 números de `GET /automation/pipeline-summary` e os 5 posts mais recentes de `GET /automation/posts`. O bloco SHALL NOT usar `AutomationPipelineDiagram` nem magicui, e a guarda `minimal-ui-source.test.ts` SHALL NOT ser alterada. Sem a feature no plano (403), SHALL mostrar aviso com link para `/settings/billing`, sem alerta e sem retry.

#### Scenario: Pipeline e posts reais
- **WHEN** `pipeline-summary` responde `{ scheduled: 2, queued: 4, published: 7, failed: 1 }` e `posts` responde 8 posts
- **THEN** o bloco mostra 2, 4, 7 e 1 e lista só os 5 primeiros posts, cada um com status e canal

#### Scenario: Plano sem a feature
- **WHEN** `GET /automation/posts` responde 403
- **THEN** o bloco mostra o texto "disponível nos planos com automação" traduzido e um link para `/settings/billing`, sem alerta e sem botão "Tentar novamente", e os números do pipeline continuam visíveis

#### Scenario: Erro de servidor nos posts
- **WHEN** `GET /automation/posts` responde 500
- **THEN** a lista de posts mostra `LoadError` com retry que refaz só essa chamada

#### Scenario: Sem posts
- **WHEN** `GET /automation/posts` responde `[]`
- **THEN** o bloco mostra o texto de vazio, sem alerta

#### Scenario: Guarda de minimalismo intacta
- **WHEN** `yarn --cwd packages/frontend test minimal-ui-source` roda
- **THEN** passa sem nenhuma alteração em `minimal-ui-source.test.ts` (`git diff` do arquivo vazio)

### Requirement: Cliente tipado de analytics em `lib/api.ts`
`lib/api.ts` SHALL exportar as funções tipadas `getUserStats`, `getClicksByMarketplace`, `getTopProducts`,
`getAutomationPipelineSummary`, `getSalesPosts` e `getMyActivity` e seus tipos (`TopProduct` com `name`). Hook e componentes
do dashboard SHALL usá-las no lugar de `api.get` inline, e `hooks/useAnalytics.ts` SHALL continuar exportando `UserStats`.

#### Scenario: Sem chamada inline
- **WHEN** se busca `api.get(` em `hooks/useAnalytics.ts`, `components/dashboard/{real-time-stats,marketplace-breakdown,top-products}.tsx` e no novo `automation-summary.tsx`
- **THEN** não há ocorrência

#### Scenario: Tipos compilam
- **WHEN** `yarn --cwd packages/frontend type-check` roda
- **THEN** termina com código 0, inclusive `dynamic-dashboard.tsx`

### Requirement: Textos do dashboard nos 7 idiomas
Os textos do dashboard (títulos, subtítulos, vazios, erros, "Tentar novamente", aviso de plano, rótulos do bloco de automação,
anúncios da `LiveRegion`) SHALL vir do namespace `Dashboard` de `messages/{pt,en,es,ja,ko,zh,ar}.json`, com as mesmas chaves nos
7 arquivos. Textos novos em es, ja, ko, zh e ar SHALL ser marcados para revisão nativa na descrição do PR.

#### Scenario: Paridade de chaves
- **WHEN** `yarn --cwd packages/frontend test messages` roda
- **THEN** os 7 arquivos têm exatamente as mesmas chaves, inclusive `Dashboard.*`, e nenhum valor está vazio

#### Scenario: Texto em outro idioma
- **WHEN** o dashboard renderiza com o provider de `en`
- **THEN** o título do bloco de top produtos, o botão de retry e o aviso de plano aparecem em inglês, sem o texto em português

#### Scenario: Sem texto fixo em português
- **WHEN** se busca "Tentar novamente", "Nenhum clique", "Top Produtos" e "neste mês" em `src/components/dashboard/{real-time-stats,marketplace-breakdown,top-products,automation-summary}.tsx`
- **THEN** não há ocorrência
