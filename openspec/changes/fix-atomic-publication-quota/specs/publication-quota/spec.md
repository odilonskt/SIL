## ADDED Requirements

### Requirement: A cota de publicações conta só o que foi publicado ou está para publicar
`PlanAccessService.assertCanPublish` SHALL contar, no mês corrente, todos os `SalesPost` do usuário exceto os com status
`DRAFT` ou `CANCELED`. A regra é por exclusão: um status novo (como o `ASSISTED` da #176) conta por padrão.

#### Scenario: Rascunho rejeitado devolve a cota
- **WHEN** o usuário tem limite 10, 9 posts `SENT` no mês e 1 rascunho que é rejeitado (fica `CANCELED`)
- **THEN** um novo `POST /automation/posts` é aceito (9 contam, não 10)

#### Scenario: Rascunho pendente não consome
- **WHEN** uma campanha `SEMI_AUTOMATIC` gera 5 rascunhos `DRAFT` para um usuário com limite 3 e nenhum post publicado
- **THEN** a aprovação dos 3 primeiros é aceita e a do quarto recebe `403` com a mensagem de limite

#### Scenario: Status novo conta por padrão
- **WHEN** existe um `SalesPost` com um status que não é `DRAFT` nem `CANCELED` (ex.: `ASSISTED`, envio assistido)
- **THEN** ele entra na contagem da cota

#### Scenario: Publicação que falhou conta
- **WHEN** o usuário tem limite 2, 1 post `SENT` e 1 post `FAILED` no mês
- **THEN** um novo post recebe `403` com a mensagem de limite

### Requirement: Checagem e criação são atômicas por usuário
Todo caminho que consome cota de publicação SHALL tomar a trava por usuário (`lockUserPublishing`), contar com
`assertCanPublish(userId, tx)` e criar ou transicionar o post, nessa ordem e numa única transação. A recusa SHALL NOT
deixar `SalesPost` nem `SalesPostTarget` gravados.

#### Scenario: Caminhos cobertos
- **WHEN** um `SalesPost` é criado fora de `DRAFT` ou passa de `DRAFT` para `SCHEDULED`
- **THEN** isso acontece em `SalesPostsService.create`, `SalesPostsService.approve`, `CampaignsService.runOnce`
  (manual e agendada) ou `ComposerService.compose`, e todos seguem a ordem trava → contagem → escrita

#### Scenario: Requisições paralelas no limite
- **WHEN** o usuário tem limite 5 e 4 publicações no mês, e 3 `POST /automation/posts` chegam ao mesmo tempo
- **THEN** exatamente 1 post é criado e as outras 2 respondem `403` com a mensagem de limite

#### Scenario: Composer e execução de campanha ao mesmo tempo
- **WHEN** falta 1 publicação na cota e um `POST /sales-posts/compose` em modo publish concorre com a execução agendada de
  uma campanha `AUTOMATIC` do mesmo usuário
- **THEN** só um dos dois cria o post; o outro recebe `403` (composer) ou falha a execução sem publicar (campanha)

#### Scenario: Execução de campanha pulada não consome cota
- **WHEN** uma execução de campanha não tem oferta elegível e termina sem criar post (execução pulada da #125)
- **THEN** a contagem da cota não muda, porque a reserva acontece junto do `salesPost.create`, depois da seleção da
  oferta, e não em `assertRunnable`

#### Scenario: Ordem das chamadas
- **WHEN** `SalesPostsService.create` é chamado com cota disponível
- **THEN** a trava é tomada antes da contagem, a contagem usa o cliente da transação e a criação acontece na mesma
  transação, depois da contagem

#### Scenario: Recusa não deixa lixo
- **WHEN** `assertCanPublish` recusa dentro da transação de `create` ou de `runOnce`
- **THEN** nenhum `SalesPost`, `SalesPostTarget` ou job na fila de dispatch é criado

### Requirement: A cota de links de afiliado também não estoura em paralelo
`AffiliateLinksService.create` SHALL manter a checagem rápida de `assertCanGenerateAffiliateLink` antes de chamar o
provedor do marketplace e SHALL recontar sob uma trava de transação por usuário, própria dos links, na mesma
transação do `affiliateLink.create`. A trava SHALL NOT ficar aberta durante a chamada de rede ao provedor.

#### Scenario: Links paralelos no limite
- **WHEN** o usuário tem limite 20 links no mês e 19 gerados, e 3 `POST /affiliate-links` chegam ao mesmo tempo
- **THEN** exatamente 1 link é gravado e os outros 2 respondem `403` com a mensagem de limite de links

#### Scenario: Sem cota, o provedor nem é chamado
- **WHEN** o usuário já está no limite de links
- **THEN** a resposta é `403` e o provedor do marketplace não recebe requisição

### Requirement: Os limites continuam só no PlanAccessService
Nenhum serviço fora de `shared/plan-access/` SHALL consultar `Subscription` ou `Plan` para decidir cota; as
contagens novas SHALL usar `assertCanPublish(userId, tx)` e `assertCanGenerateAffiliateLink(userId, tx)`.

#### Scenario: Sem query ad hoc de plano
- **WHEN** se procura `subscription.findUnique` ou `plan.findUnique` nos serviços alterados por esta change
- **THEN** só `plan-access.service.ts` aparece
