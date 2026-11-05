## ADDED Requirements

### Requirement: Página de análises por canal
O frontend SHALL ter a página de análises (`/analytics`) com filtro de período (7 dias / mensal), gráfico de cliques
por canal, seção de público (dispositivo e navegador) e seção de correlações, consumindo o contrato de
`design.md`. O gráfico SHALL ter alternativa textual (tabela) e os filtros SHALL ser operáveis por teclado.

#### Scenario: Troca de período
- **Dado** a página carregada em 7 dias
- **Quando** o usuário escolhe "mensal" pelo teclado
- **Então** é feita nova requisição com `period=monthly` e o gráfico e a tabela atualizam

#### Scenario: Cliques sem origem
- **Dado** a API devolvendo itens com `platform: null`
- **Quando** a página renderiza
- **Então** esses cliques aparecem sob o rótulo i18n "sem origem"

### Requirement: Estado vazio e erro sem dados inventados
A página SHALL mostrar estado vazio i18n quando `total` for 0 e estado de erro quando a API falhar, e MUST NOT
exibir números, gráficos ou exemplos sem o rótulo "Exemplo".

#### Scenario: Sem cliques
- **Dado** a API devolvendo `total: 0` e `series: []`
- **Quando** a página renderiza
- **Então** aparece o estado vazio e nenhum gráfico ou número de exemplo

#### Scenario: Falha da API
- **Dado** a API respondendo erro
- **Quando** a página renderiza
- **Então** aparece mensagem de erro i18n e nenhum dado fictício

### Requirement: Correlações respeitam a amostra
A seção de correlações SHALL mostrar a amostra `n` e, quando a API devolver `sufficient: false`, SHALL mostrar
"dados insuficientes" no lugar do gráfico, sem aplicar limite próprio.

#### Scenario: Amostra insuficiente
- **Dado** a resposta com `hourOfDay: { sufficient: false, n: 29 }`
- **Quando** a página renderiza
- **Então** aparece o texto i18n "dados insuficientes" com n = 29 e nenhum gráfico de horário

#### Scenario: Amostra suficiente
- **Dado** a resposta com `sufficient: true`, `n: 30` e `series`
- **Quando** a página renderiza
- **Então** o gráfico aparece junto de "n = 30" e do aviso de que correlação não é causalidade

### Requirement: Público agregado sem dados pessoais nem demografia
A seção de público SHALL exibir só contagens por dispositivo e navegador, e MUST NOT exibir IP, user agent cru, idade,
gênero ou localização, nem prometer esses dados em qualquer texto.

#### Scenario: Seção de público
- **Dado** a resposta de `/analytics/audience`
- **Quando** a página renderiza
- **Então** só há contagens de dispositivo e navegador, e nenhum texto menciona dados demográficos

### Requirement: i18n completo e só tokens de cor
Todos os textos da página SHALL existir nos 7 idiomas (`ar, en, es, ja, ko, pt, zh`) e os estilos SHALL usar só
tokens de cor do design system.

#### Scenario: Chaves completas
- **Quando** se compara as chaves do namespace novo entre os 7 arquivos de `packages/frontend/messages/`
- **Então** todos têm o mesmo conjunto de chaves, com pt preenchido primeiro

#### Scenario: Sem cores literais
- **Quando** se busca `#[0-9a-fA-F]{3,8}` e `rgb(` nos arquivos novos da página
- **Então** não há ocorrência
