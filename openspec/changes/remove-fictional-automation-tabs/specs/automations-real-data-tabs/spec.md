## ADDED Requirements

### Requirement: A aba Dashboard de `/automations` mostra só valores devolvidos pela API
`DynamicDashboard` SHALL buscar `GET /analytics/stats` e `GET /automation/pipeline-summary` e exibir apenas os valores
devolvidos: campanhas ativas (`activeCampaigns`), links gerados (`totalLinks`), cliques totais (`totalClicks`), posts na
fila (`queued`), publicados (`published`) e com falha (`failed`). Nenhum número, percentual ou variação SHALL existir como
literal no componente.

#### Scenario: Valores reais exibidos
- **WHEN** `GET /analytics/stats` responde `{ totalLinks: 10, totalClicks: 25, totalCampaigns: 3, activeCampaigns: 2 }` e
  `GET /automation/pipeline-summary` responde `{ scheduled: 2, queued: 4, published: 7, failed: 1 }`
- **THEN** o cartão "Campanhas ativas" mostra `2`, "Links gerados" mostra `10`, "Cliques totais" mostra `25`, e os cartões de
  posts mostram `4` (na fila), `7` (publicados) e `1` (com falha)

#### Scenario: Zero é mostrado como zero
- **WHEN** as duas APIs respondem com todos os contadores iguais a `0`
- **THEN** cada cartão mostra `0` (nunca vazio nem ausente) e não aparece estado de erro

#### Scenario: Carregando
- **WHEN** as duas requisições ainda não terminaram
- **THEN** a aba mostra esqueletos no lugar dos números e nenhum valor numérico

#### Scenario: Falha nas duas APIs
- **WHEN** as duas requisições rejeitam (por exemplo status 500 ou rede)
- **THEN** a aba mostra uma mensagem com `role="alert"` e um botão "Tentar novamente", e nenhum número é exibido

#### Scenario: Tentar novamente
- **WHEN** a pessoa aciona "Tentar novamente" e as duas requisições passam a responder com sucesso
- **THEN** a mensagem de erro some e os valores devolvidos aparecem; as duas rotas foram chamadas outra vez

#### Scenario: Falha parcial
- **WHEN** `GET /analytics/stats` responde com sucesso e `GET /automation/pipeline-summary` rejeita
- **THEN** os cartões de campanhas, links e cliques mostram os valores e só o bloco de posts mostra o erro com "Tentar novamente"

#### Scenario: Nada inventado
- **WHEN** se procura em `dynamic-dashboard.tsx` por `1,248`, `8,392`, `3.2%`, `mockMetrics`, `Atualizado em tempo real`,
  `Taxa de Cliques` e `horários de pico`
- **THEN** a busca não devolve nenhum resultado

### Requirement: A aba Dashboard não tem controle sem ação
Todo elemento interativo de `DynamicDashboard` SHALL ter destino ou ação: link (`<a>`/`Link`) com `href` real ou botão com
`onClick`. Os cartões de métricas SHALL ser apenas informativos, sem `cursor-pointer`, sem `onMouseEnter` e sem botão
dentro. As "Ações rápidas" SHALL ser links para `/affiliate-links` e `/reports`.

#### Scenario: Sem botão sem ação
- **WHEN** `DynamicDashboard` é renderizado com as duas APIs respondendo com sucesso
- **THEN** não há `<button>` sem handler: o teste lista os botões e cada um tem `onClick` efetivo ou não existe (no estado
  de sucesso a aba só tem links)

#### Scenario: Ações rápidas levam a rotas existentes
- **WHEN** a aba Dashboard é renderizada
- **THEN** existem os links "Gerenciar links" com `href="/affiliate-links"` e "Ver relatórios" com `href="/reports"`

#### Scenario: Cartões não parecem clicáveis
- **WHEN** se procura em `dynamic-dashboard.tsx` por `cursor-pointer`
- **THEN** a busca não devolve nenhum resultado

### Requirement: A aba Timeline não exibe eventos fictícios
`CampaignTimeline` SHALL mostrar um estado vazio honesto informando que o histórico de execuções ainda não está
disponível, sem chamar a API, sem lista de eventos e sem botões "Pausar" ou "Publicar agora". Nenhum título, descrição,
data ou contagem de evento SHALL existir como literal no componente.

#### Scenario: Estado vazio honesto
- **WHEN** a aba Timeline é aberta
- **THEN** aparece o texto "O histórico de execuções ainda não está disponível." (ou equivalente fixado no teste), sem
  nenhum item de lista de evento e sem o selo "em andamento"

#### Scenario: Sem controles sem ação
- **WHEN** a aba Timeline é renderizada
- **THEN** não há botão com o nome "Pausar", "Publicar agora" ou "Detalhes"

#### Scenario: Nenhuma requisição
- **WHEN** a aba Timeline é renderizada com `@/lib/api` mockado
- **THEN** nenhuma chamada a `api.get`, `api.post` ou `api.patch` é feita

#### Scenario: Nada inventado
- **WHEN** se procura em `campaign-timeline.tsx` por `mockEvents`, `Black Friday`, `Produtos em Alta`,
  `Testes de Conversão` e `Anúncio de Novidades`
- **THEN** a busca não devolve nenhum resultado

### Requirement: O único fluxo de criação é o assistente real
O passo a passo decorativo SHALL deixar de existir: `campaign-flow.tsx` é removido, a aba "Criar" sai da lista de abas e
nenhum texto "será carregado aqui" nem botão "Criar Campanha" que não chame API SHALL permanecer em `/automations`.
O botão "Nova automação" da aba Campanhas SHALL continuar abrindo `AutomationWizard`.

#### Scenario: Abas da página
- **WHEN** `app/automations/page.tsx` é renderizado
- **THEN** a lista de abas tem exatamente "Dashboard", "Timeline" e "Campanhas", nessa ordem, e nenhuma aba "Criar"

#### Scenario: Componente removido
- **WHEN** se procura `campaign-flow` e `CampaignFlow` em `packages/frontend/src`
- **THEN** a busca não devolve nenhum resultado

#### Scenario: Assistente real preservado
- **WHEN** a aba Campanhas é aberta por um usuário autenticado e se aciona "Nova automação"
- **THEN** o `AutomationWizard` abre (comportamento atual, sem mudança)

### Requirement: `/automations` tem um único `<h1>` em qualquer aba
`app/automations/page.tsx` SHALL renderizar um único `<h1>` "Automações" acima das abas, e o conteúdo das abas SHALL usar
`<h2>` ou inferior, inclusive o cabeçalho de `AutomationsPage` ("Campanhas").

#### Scenario: Aba padrão
- **WHEN** a página é renderizada com a aba Dashboard ativa
- **THEN** existe exatamente um elemento com `role="heading"` de nível 1, com o texto "Automações"

#### Scenario: Aba Campanhas
- **WHEN** a aba Campanhas é ativada por um usuário autenticado
- **THEN** continua existindo exatamente um heading de nível 1 e o cabeçalho "Campanhas" é de nível 2

### Requirement: As abas usam apenas cores semânticas
`dynamic-dashboard.tsx` e `campaign-timeline.tsx` SHALL usar apenas tokens semânticos de `globals.css` (por exemplo
`bg-muted`, `text-muted-foreground`, `text-destructive`, `bg-primary/10`), sem classes de paleta literal do Tailwind
(`bg-blue-500`, `text-green-600`, `from-purple-500` e similares).

#### Scenario: Busca por cor literal
- **WHEN** se procura nos dois arquivos pela regex
  `(bg|text|border|from|to|via|ring)-(gray|slate|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]+`
- **THEN** a busca não devolve nenhum resultado
