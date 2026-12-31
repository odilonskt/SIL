## ADDED Requirements

### Requirement: Toda tela do caminho tem a próxima ação
Lojas, links de afiliado, cupons, composer e automações SHALL ter, no estado vazio e após concluir a ação, um link
para o passo seguinte, sem beco sem saída.

#### Scenario: Primeira loja salva
- **WHEN** a pessoa salva a primeira loja
- **THEN** a confirmação oferece gerar o primeiro link

#### Scenario: Primeiro link criado
- **WHEN** a pessoa cria um link
- **THEN** a tela oferece divulgar esse produto no composer

#### Scenario: Bloqueio do plano
- **WHEN** uma ação é recusada pelo plano
- **THEN** o aviso diz a regra e leva à assinatura

### Requirement: Plano visível no menu
O menu logado SHALL ter um item que leva direto à assinatura.

#### Scenario: Ir ao plano
- **WHEN** a pessoa logada abre o menu
- **THEN** chega em `/settings/billing` em um clique
