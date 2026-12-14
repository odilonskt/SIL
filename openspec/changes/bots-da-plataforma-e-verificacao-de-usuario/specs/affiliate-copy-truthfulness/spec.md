## ADDED Requirements

### Requirement: Texto sobre links de afiliado descreve o que o SIL faz (BR-CHAN-023)

O texto do produto SHALL dizer que o SIL **facilita** a criação do link de afiliado com as integrações e regras de cada
loja, a partir das chaves/tag que o usuário cadastra. Nenhum texto SHALL afirmar que os links são "gerados pelas APIs
oficiais" de todas as lojas, nem prometer venda ou comissão.

#### Scenario: nenhuma frase promete API oficial para todas as lojas
- **WHEN** os 7 arquivos `messages/*.json` são lidos
- **THEN** nenhuma chave de landing, FAQ ou SEO contém a afirmação de que os links são gerados pelas APIs oficiais das lojas

#### Scenario: paridade de idiomas
- **WHEN** as chaves alteradas são comparadas entre pt, en, es, ja, ko, zh e ar
- **THEN** o conjunto de chaves é idêntico nos 7 arquivos

#### Scenario: o texto da Awin continua
- **WHEN** a nota da Awin é lida
- **THEN** ela permanece, porque descreve o fluxo real
