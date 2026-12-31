## ADDED Requirements

### Requirement: Vocabulário sem jargão nas telas do cliente
Os textos das telas do cliente SHALL seguir a tabela do design e SHALL NOT usar "marketplace", "MCP", "Redis",
"endpoint", "BRL" nem "Chave de API" fora das exceções listadas num teste (documentação técnica, admin, descrições de
busca e nomes de campo de terceiros).

#### Scenario: Termo volta a aparecer
- **WHEN** uma mensagem pt do cliente passa a conter "marketplace" fora das exceções
- **THEN** o teste de vocabulário falha citando a chave

### Requirement: Mesma mudança nos 7 idiomas
Cada chave criada ou alterada SHALL existir e ser traduzida em pt, en, es, zh, ja, ko e ar.

#### Scenario: Paridade
- **WHEN** o teste `src/i18n/messages.test.ts` roda
- **THEN** os 7 arquivos têm as mesmas chaves

### Requirement: Telas de compra e conexão sem texto fixo
Assinatura, planos, chaves, lojas, ajuda e o pedido de login SHALL ler o texto de `messages`, mantendo o comportamento.

#### Scenario: Pagamento em inglês
- **WHEN** a pessoa com idioma inglês abre `/settings/billing`
- **THEN** botões, títulos, avisos e situações aparecem em inglês

### Requirement: Campo de terceiro mantém o nome e ganha ajuda
Campo cujo valor é copiado de outro site SHALL manter o nome que esse site usa e SHALL ter uma frase, ligada ao campo
para leitor de tela, dizendo onde encontrá-lo.

#### Scenario: Credencial da Shopee
- **WHEN** a pessoa abre a configuração da Shopee
- **THEN** vê "App ID" e "Secret" com a indicação de onde copiar cada um
