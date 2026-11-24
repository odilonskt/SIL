## ADDED Requirements

### Requirement: Automação é uma Campaign com pipeline fixo
O sistema SHALL representar cada automação como uma `Campaign`, executando um pipeline fixo (gatilho, seleção,
link, conteúdo, aprovação, publicação, registro), e SHALL NOT oferecer ações livres configuráveis pelo usuário.

#### Scenario: Automação existente continua funcionando
- **WHEN** uma `Campaign` criada antes desta decisão é executada
- **THEN** ela segue o mesmo pipeline, sem migração de dados para outro modelo

### Requirement: Registro de execução com retenção
Cada execução de uma automação SHALL ser registrada em `CampaignRun`, e registros com mais de 90 dias SHALL ser
removidos por limpeza periódica.

#### Scenario: Execução antiga é limpa
- **WHEN** a limpeza periódica roda e existe um `CampaignRun` com mais de 90 dias
- **THEN** esse registro é removido e os mais recentes permanecem

### Requirement: Link gerado pelo usuário na v1
A automação SHALL publicar apenas produtos que já tenham `AffiliateLink` do dono, e SHALL NOT gerar link a partir
da URL do produto na v1.

#### Scenario: Produto sem link do dono
- **WHEN** o produto escolhido não tem `AffiliateLink` do dono da automação
- **THEN** a automação não o publica
