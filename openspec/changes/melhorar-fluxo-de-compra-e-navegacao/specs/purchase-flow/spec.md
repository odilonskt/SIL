## ADDED Requirements

### Requirement: Preços com estado de carregamento
`/precos` SHALL mostrar o esqueleto no formato dos cartões enquanto carrega, além dos estados de erro e vazio.

#### Scenario: API lenta
- **WHEN** a resposta dos planos ainda não chegou
- **THEN** aparece o esqueleto anunciado como carregando, e não um texto "…"

### Requirement: Escolha do plano sobrevive ao login
O plano e o ciclo escolhidos SHALL chegar à tela de assinatura por cadastro, login, Google e pela tela que pede login.

#### Scenario: Sessão expirada na assinatura
- **WHEN** alguém sem sessão abre `/settings/billing?plan=PRO&cycle=YEARLY` e entra
- **THEN** volta a essa mesma tela com o plano anual escolhido

#### Scenario: Destino externo recusado
- **WHEN** `next` aponta para outro site
- **THEN** o login leva ao painel

### Requirement: Confirmação leva ao primeiro uso
Com o pagamento confirmado pelo servidor, a tela SHALL mostrar uma ação principal para o próximo passo pendente; sem
confirmação no tempo de espera, SHALL oferecer um botão para consultar de novo.

#### Scenario: Sem ID de afiliado
- **WHEN** o pagamento é confirmado e a pessoa não configurou nenhuma loja
- **THEN** a ação principal é configurar o ID de afiliado

#### Scenario: Confirmação demorou
- **WHEN** as consultas automáticas terminam sem confirmação
- **THEN** há um botão que consulta de novo, sem criar outro pagamento

#### Scenario: Endereço forjado
- **WHEN** alguém abre `?status=success` sem pagamento confirmado
- **THEN** a tela não diz que o plano mudou
