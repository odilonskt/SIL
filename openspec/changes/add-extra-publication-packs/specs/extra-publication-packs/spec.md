## ADDED Requirements

### Requirement: Saldo extra só entra com pagamento confirmado
O sistema SHALL creditar publicações extras somente quando o Stripe confirmar o pagamento do pacote, e SHALL creditar
no máximo uma vez por evento (idempotência).

#### Scenario: Webhook repetido
- **WHEN** o mesmo evento de pagamento confirmado chega duas vezes
- **THEN** o saldo é creditado uma única vez

### Requirement: Cota do plano primeiro, saldo extra depois
`assertCanPublish` SHALL permitir publicar enquanto houver cota do plano e, esgotada a cota, enquanto houver saldo
extra, consumindo uma unidade do saldo por publicação. Sem cota e sem saldo SHALL recusar com 403.

#### Scenario: Cota esgotada com saldo
- **WHEN** o usuário usou toda a cota do plano e tem saldo extra
- **THEN** a publicação é aceita e o saldo diminui em um

#### Scenario: Cota esgotada sem saldo
- **WHEN** o usuário usou toda a cota e não tem saldo extra
- **THEN** a publicação é recusada com 403 e a resposta indica a opção de comprar pacote

### Requirement: Saldo é do dono
O saldo SHALL ser lido e consumido apenas para o `userId` autenticado; nenhum id vindo do cliente amplia o acesso.

#### Scenario: Outro usuário
- **WHEN** um usuário tenta consumir ou ver o saldo de outro
- **THEN** a operação não afeta nem revela o saldo do outro
