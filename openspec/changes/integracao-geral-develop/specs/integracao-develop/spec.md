## ADDED Requirements

### Requirement: Ordem de integração respeita as pilhas
O processo SHALL integrar um PR de pilha na `develop` somente depois que sua base entrou e o PR foi retargetado para `develop`.

#### Scenario: Pilha do chatbot
- **GIVEN** a pilha #944 -> #946 -> #975 -> #977
- **WHEN** #946 está pronto e #944 ainda não entrou
- **THEN** `gh pr view 946 --json baseRefName` mostra base diferente de `develop` e o merge não é feito

#### Scenario: Base apagada
- **GIVEN** um PR filho aberto sobre a branch X
- **WHEN** X vai ser apagada
- **THEN** `gh pr view <n> --json baseRefName` já mostra `develop` antes do `--delete-branch`

### Requirement: Só entra PR sem conflito e com CI verde
Um PR SHALL ter `mergeable=MERGEABLE` e nenhum check em FAILURE antes de entrar.

#### Scenario: PR com conflito
- **GIVEN** #996 ou #1004 com `mergeable=CONFLICTING`
- **WHEN** a integração chega neles
- **THEN** o autor faz rebase e `gh pr checks <n>` fica sem falhas antes do merge

#### Scenario: PR de integração duplicado
- **GIVEN** #996 e #997 repetem as cadeias canvas e chatbot
- **WHEN** o dono decide (design.md)
- **THEN** a decisão fica registrada no PR e nenhum dos dois entra antes dela

### Requirement: Decisões do dono não são tomadas pelos agentes
Node 24 (#932), destino de #978, fechar #996/#997/#1004 e dividir #836 SHALL esperar resposta registrada do dono.

#### Scenario: Node 24 sem decisão
- **GIVEN** #932 sem decisão registrada
- **WHEN** alguém tenta mesclá-lo
- **THEN** `.nvmrc` continua em 22 e `node scripts/check-node-version.js` passa
