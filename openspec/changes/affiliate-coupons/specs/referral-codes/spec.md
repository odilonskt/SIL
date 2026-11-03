## ADDED Requirements

### Requirement: Código de indicação aleatório e único por usuário
O sistema SHALL atribuir a cada usuário no máximo um `ReferralCode`, com `code` aleatório não sequencial de 8 caracteres, único globalmente, gerado no servidor.

#### Scenario: Código tem formato e unicidade
- **WHEN** um usuário obtém seu código pela primeira vez
- **THEN** o código tem 8 caracteres e uma segunda chamada devolve o mesmo código

#### Scenario: Colisão é resolvida
- **WHEN** o código gerado já existe
- **THEN** o servidor gera outro e nunca cria dois códigos iguais

### Requirement: Cadastro com indicação e bloqueio de auto-indicação
`RegisterDto.ref` SHALL ser opcional, validado por regex e tamanho, e gravado em `ReferralSignup` (`referredUserId` único) dentro de `AuthService.register`. Código inexistente ou inativo SHALL NOT impedir o cadastro. Auto-indicação SHALL ser bloqueada.

#### Scenario: Cadastro com ref válido
- **WHEN** alguém se cadastra com `ref` de um código ativo de outro usuário
- **THEN** existe um `ReferralSignup` ligando o novo usuário ao código

#### Scenario: Ref mal formado
- **WHEN** o cadastro traz `ref` fora do formato (tamanho ou caracteres)
- **THEN** a resposta é 400

#### Scenario: Ref inexistente ou inativo
- **WHEN** o cadastro traz `ref` bem formado, mas inexistente ou inativo
- **THEN** o cadastro conclui sem `ReferralSignup` e a resposta não revela o motivo

#### Scenario: Auto-indicação
- **WHEN** o dono do código é o próprio novo usuário
- **THEN** nenhum `ReferralSignup` é criado

#### Scenario: Login social não captura ref
- **WHEN** um usuário é criado por OAuth
- **THEN** nenhum `ReferralSignup` é criado (limite do v1 declarado)

### Requirement: Desconto de primeira compra calculado só no servidor
`PaymentsService.createCheckout` SHALL aplicar o desconto de `REFERRAL_DISCOUNT_PERCENT` ao `unit_price` apenas na primeira compra de quem tem `ReferralSignup`, por meio de `referralDiscountFor(userId, plan)` compartilhada por checkout e webhook. O `external_reference` SHALL permanecer `userId:planId`. Qualquer preço, desconto ou código enviado pelo cliente no checkout SHALL ser ignorado.

#### Scenario: Primeira compra recebe desconto
- **WHEN** um usuário indicado, sem pagamento anterior, cria checkout de um plano de 100,00 com percentual 10
- **THEN** a preferência do Mercado Pago sai com `unit_price` 90,00 e `external_reference` igual a `userId:planId`

#### Scenario: Segunda compra sem desconto
- **WHEN** o mesmo usuário já tem pagamento confirmado ou conversão e cria novo checkout
- **THEN** `unit_price` é o preço cheio do plano

#### Scenario: Usuário sem indicação
- **WHEN** um usuário sem `ReferralSignup` cria checkout
- **THEN** `unit_price` é o preço cheio

#### Scenario: Valor calculado no cliente é ignorado
- **WHEN** o corpo do checkout inclui `price`, `discount` ou `code`
- **THEN** o campo é rejeitado ou ignorado e o preço vem só do plano no banco

#### Scenario: Percentual configurável com limites
- **WHEN** `REFERRAL_DISCOUNT_PERCENT` está ausente, 0, 51 ou não numérico
- **THEN** ausente vale 10; 0, 51 e não numérico falham na validação Zod de `env.schema.ts`; valores de 1 a 50 são aceitos

### Requirement: Conversão registrada só com pagamento aprovado e de forma idempotente
`activateSubscriptionFromPayment` SHALL registrar um `ReferralConversion` (`paymentId` único, `referredUserId` único, `referralCodeId`, `planId`, `amountCents`, `discountCents`) por `upsert`, depois do upsert de `Payment`, apenas para pagamento `approved`.

#### Scenario: Pagamento aprovado gera uma conversão
- **WHEN** o webhook confirma um pagamento `approved` de usuário indicado
- **THEN** existe exatamente uma `ReferralConversion` com o `paymentId` e `discountCents` coerente com o valor pago

#### Scenario: Webhook repetido não duplica
- **WHEN** a mesma notificação chega duas vezes, inclusive em paralelo
- **THEN** continua existindo uma única conversão

#### Scenario: Desconto duplicado
- **WHEN** um segundo pagamento aprovado do mesmo indicado chega com outro `paymentId`
- **THEN** nenhuma segunda conversão é criada (unique em `referredUserId`)

#### Scenario: Pagamento não aprovado e estorno
- **WHEN** o pagamento está `pending`, `rejected` ou reembolsado
- **THEN** nenhuma conversão é criada, e um estorno posterior NÃO reverte conversão existente (limite do v1)

### Requirement: Validação pública de código sem enumeração
`GET /referrals/validate?code=` SHALL ser `@Public()`, com throttle estrito (cerca de 10 por minuto por IP, no throttler `default`), e SHALL responder `{ valid: boolean }` sem dado do dono, com formato e status idênticos para código inexistente e inativo.

#### Scenario: Mesmo formato para inexistente e inativo
- **WHEN** se valida um código inexistente e um código inativo
- **THEN** as duas respostas têm o mesmo status e o mesmo corpo `{ "valid": false }`

#### Scenario: Código válido não vaza dados
- **WHEN** se valida um código ativo
- **THEN** a resposta é `{ "valid": true }` e não contém nome, e-mail ou id do dono

#### Scenario: Força bruta é limitada
- **WHEN** um mesmo IP faz mais de 10 chamadas em um minuto
- **THEN** as excedentes recebem 429

#### Scenario: Entrada malformada
- **WHEN** `code` está ausente ou fora do formato
- **THEN** a resposta é 400

### Requirement: Visão de indicação restrita ao próprio usuário
`GET /referrals/me` SHALL exigir autenticação e devolver apenas o código do usuário, seu link `…/register?ref=CODE` e as contagens de cadastros e conversões dele, sempre filtrando por `userId` da sessão. O frontend SHALL mostrar o cartão em `settings/billing-page.tsx` com botão copiar e o limite honesto (a plataforma não paga comissão).

#### Scenario: IDOR entre usuários
- **WHEN** o usuário A chama `GET /referrals/me` com qualquer parâmetro de id de B
- **THEN** a resposta traz só os dados de A

#### Scenario: Sem autenticação
- **WHEN** uma requisição sem token chama `GET /referrals/me`
- **THEN** a resposta é 401

#### Scenario: Link de cadastro preserva o ref
- **WHEN** alguém abre `/register?ref=CODE`
- **THEN** o `ref` é guardado em cookie SameSite Lax por cerca de 30 dias e enviado no cadastro

### Requirement: Preferência de pagamento com prazo curto
`PaymentsService.createCheckout` SHALL criar a preferência do Mercado Pago com `expires: true`, `expiration_date_from` igual a agora menos 60 segundos (tolerância de relógio) e `expiration_date_to` igual a agora mais 60 minutos, em ISO 8601 com offset `+00:00`, sem variável de ambiente nova.

#### Scenario: Preferência expira em 60 minutos
- **WHEN** um checkout é criado
- **THEN** o corpo enviado ao Mercado Pago traz `expires` verdadeiro, `expiration_date_from` 60 s no passado e `expiration_date_to` 60 min no futuro, ambos terminando em `+00:00`

### Requirement: Aviso de auditoria para desconto reutilizado
Quando o valor pago for menor que o preço do plano e o usuário não tiver indicação ou já tiver conversão de OUTRO `paymentId` (inclusive o perdedor da corrida do unique), o webhook SHALL gravar o aviso de auditoria `REFERRAL_DISCOUNT_REUSED`, SHALL NOT criar conversão e SHALL NOT bloquear a ativação do plano (o cliente já pagou). O mesmo pagamento repetido SHALL NOT gerar novo aviso.

#### Scenario: Pago menor sem direito ao desconto
- **WHEN** o webhook aprova um pagamento abaixo do preço do plano de usuário sem `ReferralSignup`
- **THEN** existe um aviso `REFERRAL_DISCOUNT_REUSED`, nenhuma conversão é criada e a assinatura fica ativa

#### Scenario: Segundo checkout pendente pago com desconto
- **WHEN** um pagamento com outro `paymentId` e valor com desconto é aprovado para quem já tem conversão
- **THEN** o aviso é gravado, não há segunda conversão e o plano é ativado

#### Scenario: Mesmo pagamento repetido
- **WHEN** a mesma notificação do mesmo `paymentId` chega de novo
- **THEN** nenhum aviso adicional é gravado

### Requirement: Limites aceitos do v1 declarados
A documentação e o design SHALL declarar como limites aceitos do v1: dois checkouts pendentes pagos dentro da janela de 60 min; pagamento pendente (boleto ou Pix) aprovado depois da expiração; auto-indicação por conta descartável (a plataforma só rastreia e não paga comissão); throttle de `/referrals/validate` virando balde global sem trust proxy (issue #25); e o bug anterior do `WebhookEvent` (issue #284), fora deste escopo.

#### Scenario: Limites visíveis na documentação
- **WHEN** se lê `docs/AFFILIATE_COUPONS.md`
- **THEN** cada limite acima aparece descrito, sem prometer comissão paga pela plataforma
