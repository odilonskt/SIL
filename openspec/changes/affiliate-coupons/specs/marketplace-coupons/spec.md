## ADDED Requirements

### Requirement: Admin gerencia cupons com validação no servidor
O sistema SHALL permitir criar, editar, pausar e excluir cupons apenas a usuários com papel ADMIN, em `/admin/coupons`, e SHALL validar no servidor que `expiresAt > startsAt`, que `value` é coerente com `kind` (PERCENT entre 1 e 100; FIXED maior que 0; FREE_SHIPPING sem `value`) e que `targetUrl` é https com host aceito pelo marketplace informado.

#### Scenario: Usuário comum não cria cupom
- **WHEN** um usuário com papel USER faz `POST /admin/coupons`
- **THEN** a resposta é 403 e nenhum cupom é criado

#### Scenario: Validade invertida é recusada
- **WHEN** um ADMIN cria um cupom com `expiresAt` igual ou anterior a `startsAt`
- **THEN** a resposta é 400

#### Scenario: Valor incoerente com o tipo é recusado
- **WHEN** um ADMIN cria um cupom `kind=PERCENT` com `value=150`, ou `kind=FREE_SHIPPING` com `value` preenchido
- **THEN** a resposta é 400

#### Scenario: targetUrl fora da allow-list é recusado
- **WHEN** um ADMIN cria um cupom `marketplace=AMAZON` com `targetUrl` de outro domínio, ou com `http://`
- **THEN** a resposta é 400

### Requirement: Afiliado lista somente cupons ativos e dentro da validade
`GET /coupons` SHALL exigir autenticação, devolver apenas cupons `ACTIVE` com `startsAt <= agora < expiresAt`, aceitar filtro `marketplace` e `limit` de 1 a 50, e nunca devolver cupom expirado, pausado ou ainda não iniciado.

#### Scenario: Cupom expirado ou pausado não aparece
- **WHEN** existem um cupom expirado, um pausado e um ativo, e um afiliado chama `GET /coupons`
- **THEN** a resposta contém apenas o cupom ativo

#### Scenario: limit fora da faixa
- **WHEN** o afiliado chama `GET /coupons?limit=0` ou `GET /coupons?limit=51`
- **THEN** a resposta é 400

#### Scenario: Sem autenticação
- **WHEN** uma requisição sem token chama `GET /coupons`
- **THEN** a resposta é 401

### Requirement: Compartilhar cupom reaproveita a geração de link de afiliado
`POST /coupons/:id/share` SHALL gerar (ou devolver o já existente) o `AffiliateLink` do próprio usuário para o `targetUrl` do cupom chamando `AffiliateLinksService.create(userId, dto)`, com `couponId` preenchido, usando a tag de afiliado do usuário, `PlanAccessService` e o provider oficial. O `couponId` SHALL ser definido pelo servidor, nunca aceito do corpo de `POST /affiliate-links`.

#### Scenario: Gera link com a tag do usuário e atribui o cupom
- **WHEN** um afiliado com tag configurada chama `POST /coupons/:id/share` para um cupom ativo
- **THEN** é criado um `AffiliateLink` com `userId` do chamador e `couponId` do cupom, e a resposta traz a `shortUrl`

#### Scenario: Cupom expirado não pode ser compartilhado
- **WHEN** o afiliado chama `POST /coupons/:id/share` de um cupom expirado ou pausado
- **THEN** a resposta é 404 e nenhum link é criado

#### Scenario: Sem tag de afiliado ou acima do limite do plano
- **WHEN** o afiliado não tem tag para o marketplace, ou excedeu o limite de links do plano
- **THEN** a resposta mantém o erro atual de `AffiliateLinksService.create` e nenhum link é criado

#### Scenario: Cliente não atribui cupom por conta própria
- **WHEN** o corpo de `POST /affiliate-links` inclui `couponId`
- **THEN** o campo é rejeitado (400) ou ignorado, e o link criado fica sem `couponId`

### Requirement: Variáveis e preset de template para cupom
O sistema SHALL oferecer as variáveis `{{couponCode}}`, `{{couponDiscount}}` e `{{couponExpires}}` no montador de fatos de template (compartilhado por campanhas) e o preset "cupom" em `content-template-presets.ts`. Um cupom expirado ou pausado no momento do envio SHALL NOT ser renderizado: as variáveis ficam sem dados do cupom e o post não o anuncia. Todo post gerado com cupom SHALL incluir o aviso "link de afiliado".

#### Scenario: Cupom válido renderiza
- **WHEN** um post é montado com um cupom ativo e dentro da validade
- **THEN** o texto contém o código, o desconto formatado e a data de validade do cupom, e o aviso "link de afiliado"

#### Scenario: Cupom expirou entre o agendamento e o envio
- **WHEN** o cupom expira antes do envio do post
- **THEN** `{{couponCode}}`, `{{couponDiscount}}` e `{{couponExpires}}` não são preenchidos com dados do cupom e o post não anuncia o cupom

#### Scenario: Variáveis existentes seguem iguais
- **WHEN** um template sem variáveis de cupom é renderizado
- **THEN** o resultado é idêntico ao anterior à mudança

### Requirement: Métricas de cliques por cupom escopadas ao usuário
O sistema SHALL expor a contagem de cliques por cupom agrupando `AffiliateLinkClick` por `couponId` dos links do próprio usuário (sempre `where userId`). A UI e a documentação SHALL declarar que "usos" são cliques nos links ligados ao cupom, que o uso real no marketplace não é observável e que a plataforma não calcula nem paga comissão.

#### Scenario: Usuário vê só os próprios cliques
- **WHEN** o usuário A e o usuário B compartilham o mesmo cupom e A consulta as métricas
- **THEN** a resposta conta só os cliques dos links de A

#### Scenario: Cupom nunca compartilhado
- **WHEN** o afiliado consulta as métricas de um cupom que ele nunca compartilhou
- **THEN** a resposta não o inclui, ou traz contagem 0, sem dados de outros usuários

### Requirement: Telas de cupom exibem aviso e limites honestos
O frontend SHALL listar cupons com filtro por marketplace, cartão com código e botão copiar, validade, "Gerar meu link" e "Criar post com este cupom", com estados de carregamento, vazio, erro e 403, textos nos 7 idiomas (namespace `Coupons`) e aviso "link de afiliado".

#### Scenario: Paridade de idiomas
- **WHEN** o teste de mensagens compara `Coupons` nos 7 arquivos de `packages/frontend/messages`
- **THEN** todos têm o mesmo conjunto de chaves

#### Scenario: Usuário sem papel ADMIN em /admin/coupons
- **WHEN** um usuário USER abre `app/admin/coupons`
- **THEN** a tela mostra o estado 403 e não exibe dados administrativos

### Requirement: Auditoria das ações de admin sobre cupons
O sistema SHALL gravar auditoria `COUPON_CREATED`, `COUPON_UPDATED` e `COUPON_DELETED` com o id do admin autor sempre que essas ações forem concluídas.

#### Scenario: Criar, editar e excluir geram auditoria
- **WHEN** um ADMIN cria, edita e exclui um cupom
- **THEN** existem três registros de auditoria, um de cada ação, com `entityId` do cupom e `userId` do admin

#### Scenario: Ação recusada não audita
- **WHEN** a criação falha por validação (400) ou por papel (403)
- **THEN** nenhum registro `COUPON_CREATED` é gravado

### Requirement: Campanha sem oferta com cupom válido
Quando nenhuma oferta da campanha tiver cupom válido no envio, o sistema SHALL montar a mensagem sem anunciar cupom e sem deixar variável de cupom crua no texto.

#### Scenario: Nenhuma oferta tem cupom válido
- **WHEN** uma campanha dispara e todos os cupons ligados estão expirados, pausados ou ausentes
- **THEN** a mensagem é montada sem texto de cupom nem placeholders `{{coupon...}}` visíveis
