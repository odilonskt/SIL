## ADDED Requirements

### Requirement: Resolução de provider por nome
Dado um nome de provedor suportado (`"mercadopago"` ou `"stripe"`), o sistema SHALL resolver exatamente um
`PaymentProvider` capaz de criar checkout e processar webhook para aquele provedor.

#### Scenario: Provedor suportado e configurado
- **WHEN** o sistema recebe uma solicitação de checkout informando um provedor com implementação registrada
- **THEN** o `PaymentProvider` correspondente é usado para criar o checkout

#### Scenario: Provedor não suportado
- **WHEN** o sistema recebe uma solicitação de checkout informando um provedor sem implementação registrada
- **THEN** o sistema recusa a operação de forma explícita (erro 4xx claro), sem cair em um provedor padrão
  silenciosamente

### Requirement: Adicionar um provedor não exige alterar um ponto central existente
Registrar um novo `PaymentProvider` SHALL ser possível adicionando uma nova implementação da interface e
registrando-a, sem modificar o código de resolução já existente para os provedores anteriores.

#### Scenario: Novo provedor é adicionado
- **WHEN** um novo `PaymentProvider` é implementado e registrado sob um nome ainda não suportado
- **THEN** o sistema passa a resolver esse nome para o novo provider, e o comportamento de resolução dos provedores
  já existentes (Mercado Pago, e qualquer outro já registrado) permanece inalterado

### Requirement: Um nome de provedor nunca resolve para mais de uma implementação
O sistema SHALL garantir, no momento de inicialização, que cada nome de provedor está associado a exatamente uma
implementação — nunca duas.

#### Scenario: Conflito de registro é detectado cedo
- **WHEN** duas implementações de `PaymentProvider` tentam se registrar sob o mesmo nome
- **THEN** o sistema falha na inicialização com um erro claro, em vez de silenciosamente usar uma das duas em
  produção

### Requirement: Extrair o Mercado Pago para o contrato não muda seu comportamento observável
Mover a lógica atual do Mercado Pago (`createPreference`, `fetchRealPayment`,
`verifyMercadoPagoSignature`) para dentro de uma implementação de `PaymentProvider` SHALL preservar, byte a byte nos
parâmetros enviados à API do Mercado Pago, o comportamento hoje existente em `payments.service.ts`: mesma URL de
API, mesmos campos do corpo da preferência (incluindo `currency_id: 'BRL'` fixo), mesmo formato de
`external_reference`, mesma rota pública de webhook (`POST /payments/webhooks/mercadopago`) e mesma verificação de
assinatura.

#### Scenario: Checkout do Mercado Pago depois da extração
- **WHEN** um usuário solicita checkout com `provider: "mercadopago"` depois da extração para `MercadoPagoProvider`
- **THEN** a preferência criada na API do Mercado Pago tem os mesmos campos (`items`, `external_reference`,
  `back_urls`, `expires`, `expiration_date_from/to`, `auto_return`, `notification_url`) que o código anterior
  enviava, e a URL de checkout devolvida vem do mesmo campo (`init_point`)

#### Scenario: Webhook do Mercado Pago depois da extração
- **WHEN** uma notificação chega em `POST /payments/webhooks/mercadopago` depois da extração
- **THEN** a verificação de assinatura, a consulta do pagamento real na API do Mercado Pago e a gravação de
  `WebhookEvent`/`Payment` seguem o mesmo comportamento que tinham antes da extração (sem regressão introduzida só
  pela refatoração)

### Requirement: Moeda e valor nunca são constantes dentro de um `PaymentProvider`
A interface `PaymentProvider` SHALL receber `amount` e `currency` como parâmetros explícitos do método de criação de
checkout — nenhuma implementação SHALL ter moeda ou valor fixados como constante no próprio código do adaptador
(exceto o Mercado Pago, cujo comportamento atual com `currency_id: 'BRL'` fixo é preservado por decisão explícita
deste change, não reaberto aqui).

#### Scenario: Chamando o mesmo provider com moedas diferentes
- **WHEN** o método de criação de checkout de um `PaymentProvider` novo (não Mercado Pago) é chamado duas vezes com
  o mesmo `amount` mas `currency` diferente
- **THEN** o checkout criado reflete a moeda recebida em cada chamada, nunca uma moeda fixa do código do adaptador
