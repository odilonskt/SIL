## ADDED Requirements

### Requirement: Acesso por papel checado no servidor
O sistema SHALL checar o papel no servidor em toda rota `admin/*` desta capability. `USER` SHALL receber 403.
`ADMIN` SHALL ter acesso completo. `SUPPORT` e `ANALYST` SHALL ter acesso somente leitura a bots, logs e clientes, e
SHALL NOT ver valores monetários nem executar ações de escrita. O papel SHALL vir do token validado, nunca do corpo ou
da query.

#### Scenario: USER é barrado
- **GIVEN** um usuário autenticado com papel `USER`
- **WHEN** ele chama qualquer rota `admin/*` desta capability
- **THEN** a resposta é 403 e nenhum dado é devolvido

#### Scenario: SUPPORT não vê valores
- **GIVEN** um usuário com papel `SUPPORT`
- **WHEN** ele chama o extrato, a receita ou o MRR
- **THEN** a resposta é 403

#### Scenario: papel enviado pelo cliente é ignorado
- **GIVEN** um `USER` que envia `role=ADMIN` no corpo ou na query
- **WHEN** ele chama uma rota `admin/*`
- **THEN** a resposta é 403

### Requirement: Toda consulta financeira e ação administrativa gera AuditLog
O sistema SHALL gravar um `AuditLog` (`action`, `entity`, `entityId`, `userId` do admin, `ip`, `userAgent`,
`createdAt`) em toda consulta financeira (receita, MRR, churn, extrato, exportação CSV) e em toda ação de escrita
(ajuste de assinatura, reenvio de recibo). O registro SHALL NOT conter valores, e-mail do cliente nem segredo.

#### Scenario: consulta de extrato é auditada
- **GIVEN** um `ADMIN` autenticado
- **WHEN** ele consulta o extrato de um cliente
- **THEN** existe um `AuditLog` com o `userId` do admin, `entity` do extrato e `entityId` do cliente consultado

#### Scenario: falha na auditoria não deixa passar ação de escrita
- **GIVEN** a gravação do `AuditLog` falha
- **WHEN** o admin ajusta uma assinatura
- **THEN** a ação não é concluída e a resposta é de erro

### Requirement: Painel de serviço e bots
O sistema SHALL expor ao `ADMIN`, `SUPPORT` e `ANALYST` a saúde das integrações e das filas, o status e os erros
recentes dos bots Discord e Telegram e a taxa de falha por canal, somente com dados agregados e sem token, chave ou
conteúdo de mensagem.

#### Scenario: taxa de falha por canal
- **GIVEN** 10 envios no período, 2 com falha no canal Telegram
- **WHEN** um `ANALYST` consulta a saúde por canal
- **THEN** o canal Telegram mostra 20% de falha e a resposta não contém token nem texto de mensagem

#### Scenario: sem dados é estado vazio
- **GIVEN** nenhum envio no período
- **WHEN** a tela de bots é aberta
- **THEN** o front mostra um estado vazio real, sem números inventados

### Requirement: Busca de logs paginada, filtrada e mascarada
O sistema SHALL oferecer busca em `AuditLog`, `RequestLog` e `ApiKeyRequestLog` com filtros por período, usuário,
endpoint e status, paginação com limite máximo por página e período máximo por consulta. `ip`/`ipAddress` e
`userAgent` SHALL ser mascarados para quem não é `ADMIN`. A resposta SHALL NOT incluir corpo de requisição, o campo
`metadata` bruto de `RequestLog` nem segredo.

#### Scenario: IP mascarado fora de ADMIN
- **GIVEN** um `RequestLog` com `ipAddress` `203.0.113.45`
- **WHEN** um `SUPPORT` busca esse log
- **THEN** o IP vem mascarado (ex.: `203.0.113.xxx`) e o `userAgent` vem omitido

#### Scenario: ADMIN vê o IP completo e a consulta é auditada
- **GIVEN** o mesmo log
- **WHEN** um `ADMIN` o busca
- **THEN** o IP vem completo e existe um `AuditLog` da consulta

#### Scenario: sem corpo nem segredo
- **GIVEN** um `RequestLog` com `metadata` contendo um header `Authorization`
- **WHEN** qualquer papel permitido busca o log
- **THEN** a resposta não contém `metadata` nem o valor do header

#### Scenario: paginação limitada
- **WHEN** o chamador pede `limit=100000`
- **THEN** a resposta usa o limite máximo definido, ou 400 se o DTO rejeitar o valor

### Requirement: Clientes e ajuste manual de assinatura
O sistema SHALL listar clientes e mostrar o detalhe (conta, assinatura, plano, trilha de auditoria) via `select`
explícito, sem hash de senha, segredo nem token. O ajuste manual de assinatura SHALL ser exclusivo de `ADMIN`,
validado por DTO e sempre auditado. Esta capability usa a issue #111 como backend desse bloco.

#### Scenario: cliente inexistente
- **GIVEN** um `id` que não existe
- **WHEN** o `ADMIN` abre o detalhe
- **THEN** a resposta é 404

#### Scenario: ajuste auditado
- **GIVEN** um `ADMIN` autenticado
- **WHEN** ele troca o plano de um cliente
- **THEN** a assinatura muda e existe um `AuditLog` da ação

#### Scenario: SUPPORT não ajusta
- **WHEN** um `SUPPORT` tenta ajustar uma assinatura
- **THEN** a resposta é 403 e nada muda

### Requirement: Receita, MRR e churn
O sistema SHALL calcular receita, MRR e churn no servidor a partir de `Payment` e `Subscription`, somente `ADMIN`
vê os valores. Como `Payment` não tem coluna de moeda, o sistema SHALL assumir BRL único e rotular todo valor como
BRL; SHALL NOT converter moeda. Somente `Payment` com `status` `CONFIRMED` conta como receita; `REFUNDED` SHALL ser
subtraído ou mostrado à parte.

#### Scenario: receita só de pagamentos confirmados
- **GIVEN** pagamentos `CONFIRMED` (100 e 50), `PENDING` (30), `FAILED` (20) e `REFUNDED` (10)
- **WHEN** o `ADMIN` consulta a receita do período
- **THEN** a receita bruta é 150, o reembolso 10 e nenhum valor é calculado no cliente

#### Scenario: período sem pagamentos
- **WHEN** o `ADMIN` consulta um período sem `Payment`
- **THEN** a resposta traz zero e o front mostra estado vazio, sem valor inventado

### Requirement: Extrato por cliente e período com CSV seguro
O sistema SHALL listar `Payment` de um cliente por período (status, valor, plano, data, `provider`) e SHALL exportar
CSV. Exportar e consultar SHALL ser exclusivos de `ADMIN`. Na exportação, toda célula de texto que começa com `=`,
`+`, `-` ou `@` SHALL ser prefixada com `'`. O CSV SHALL conter só valores calculados no servidor. Um cliente que
não existe ou a que o chamador não tenha direito SHALL resultar em 404.

#### Scenario: CSV sem injeção de fórmula
- **GIVEN** um campo de texto com valor `=HYPERLINK("http://x")`
- **WHEN** o `ADMIN` exporta o extrato
- **THEN** a célula no CSV começa com `'=HYPERLINK`

#### Scenario: extrato de cliente inexistente
- **GIVEN** um `id` de cliente que não existe
- **WHEN** o `ADMIN` pede o extrato
- **THEN** a resposta é 404 e nenhum `AuditLog` de sucesso é gravado

#### Scenario: extrato de pagamento sem usuário
- **GIVEN** um `Payment` com `userId` nulo (conta excluída)
- **WHEN** o extrato geral do período é gerado
- **THEN** a linha aparece sem dado pessoal

#### Scenario: período limitado
- **WHEN** o `ADMIN` pede um período maior que o máximo
- **THEN** a resposta é 400

### Requirement: Reenvio de recibo e extrato por e-mail
O sistema SHALL permitir ao `ADMIN` reenviar recibo ou extrato a **um** cliente por vez, pela camada de e-mail
(#164) com templates (#165), respeitando as preferências (#166), com limite de reenvios por cliente e janela de
tempo configurado em `env.schema.ts`, e SHALL gravar `AuditLog` em cada tentativa. O sistema SHALL NOT oferecer envio
em massa. O destinatário SHALL vir do cadastro do cliente, nunca do corpo da requisição.

#### Scenario: reenvio dentro do limite
- **GIVEN** um cliente com menos reenvios que o limite
- **WHEN** o `ADMIN` reenvia o recibo
- **THEN** um e-mail é enfileirado para o endereço do cadastro e existe um `AuditLog`

#### Scenario: limite excedido
- **GIVEN** um cliente que atingiu o limite na janela
- **WHEN** o `ADMIN` tenta reenviar
- **THEN** a resposta é 429 e nenhum e-mail é enfileirado

#### Scenario: destinatário vindo do cliente é ignorado
- **WHEN** o corpo traz `email` de outra pessoa
- **THEN** o campo é rejeitado ou ignorado e o envio, se feito, vai para o e-mail do cadastro

#### Scenario: sem envio em massa
- **WHEN** o corpo traz lista de clientes
- **THEN** a resposta é 400

#### Scenario: cliente inexistente
- **GIVEN** um `id` de cliente que não existe
- **WHEN** o `ADMIN` pede o reenvio
- **THEN** a resposta é 404

### Requirement: Notas fiscais fora da entrega
O sistema SHALL NOT emitir, armazenar nem exibir nota fiscal (NF-e/NFS-e) enquanto não houver decisão fiscal. O painel
SHALL NOT mostrar a seção "Notas fiscais" sem dado real.

#### Scenario: sem seção de nota fiscal
- **WHEN** o `ADMIN` abre o painel
- **THEN** não há aba, botão nem texto de nota fiscal

### Requirement: Front acessível, traduzido e com tokens
O painel SHALL usar tokens de cor do design system, ter foco visível, rótulos e navegação por teclado, mostrar estado
vazio, de carregamento e de erro reais, e ter todos os textos nos 7 idiomas (`ar`, `en`, `es`, `ja`, `ko`, `pt`,
`zh`). Valores monetários SHALL vir rotulados como BRL.

#### Scenario: idiomas completos
- **WHEN** os 7 arquivos de `packages/frontend/messages/` são comparados
- **THEN** todas as chaves novas do painel existem nos 7

#### Scenario: sem cor hexadecimal fixa
- **WHEN** os componentes novos são verificados
- **THEN** não há hex nem classe de cor fora dos tokens

### Requirement: Métricas de clientes (fase "clientes", #813)
O sistema SHALL expor somente ao `ADMIN` as métricas de clientes de `BR-ADM-001` (a confirmar pelo dono: total, novos,
ativos, inativos, por plano) e uma lista paginada com busca e filtros. `period` SHALL ser 7, 30 ou 90 e `limit` no
máximo 50, senão 400. As contagens SHALL ser agregadas no banco; só os agregados PODEM ser cacheados (TTL curto), nunca
a lista. Toda consulta SHALL gerar `AuditLog` sem e-mail nem termo de busca, e a lista SHALL usar `select` explícito.

#### Scenario: só ADMIN
- **WHEN** `USER`, `SUPPORT` ou `ANALYST` chamam `GET admin/customers/metrics` ou `GET admin/customers`
- **THEN** a resposta é 403 e nenhum dado é devolvido
- **NOTE** exceção às rotas de clientes em relação a "Acesso por papel" (SUPPORT/ANALYST somente leitura): a
  implementação restringe a ADMIN; manter até o dono confirmar (BR-ADM, dúvida 4)

#### Scenario: período validado
- **WHEN** o ADMIN pede `period=15`
- **THEN** a resposta é 400; com `period=30` a resposta é 200

#### Scenario: contagens corretas
- **GIVEN** 5 `USER`, 1 com `isActive=false`, 2 criados nos últimos 7 dias
- **WHEN** o ADMIN consulta com `period=7`
- **THEN** total 5, ativos 4, inativos 1, novos 2

#### Scenario: por plano
- **GIVEN** 2 assinaturas ACTIVE no tier PRO e 1 cliente sem assinatura ativa
- **WHEN** o ADMIN consulta
- **THEN** PRO mostra 2 e "sem plano ativo" mostra 1

#### Scenario: limite da lista
- **WHEN** o ADMIN pede `limit=51`
- **THEN** a resposta é 400; `limit=50` devolve no máximo 50 itens com total e página

#### Scenario: busca sem vazar
- **WHEN** o ADMIN busca por parte do e-mail
- **THEN** a lista traz só os campos do `select` (sem `password`) e o `AuditLog` não contém o termo buscado

#### Scenario: auditoria
- **WHEN** o ADMIN consulta métricas ou lista
- **THEN** existe um `AuditLog` com o `userId` do admin e `entity` de métricas de clientes

#### Scenario: cache só de agregados
- **GIVEN** duas consultas de métricas dentro do TTL
- **WHEN** um cliente é desativado entre elas e a lista é consultada
- **THEN** a lista reflete a mudança na hora e as métricas só após o TTL

#### Scenario: estados do front
- **WHEN** a tela carrega, falha ou não tem clientes
- **THEN** mostra carregando, erro com nova tentativa e estado vazio real, com foco e teclado acessíveis

### Requirement: Cancelados e conversão teste→pago indisponíveis até definição do dono
O sistema SHALL NOT calcular "clientes cancelados" nem "conversão teste→pago" até o dono definir a regra
(`Subscription.cancelAtPeriodEnd`/`canceledAt` não são gravados, #102; não há campo de teste no schema). A API SHALL
devolver essas métricas com `available: false` e valor `null`, e a UI SHALL mostrar "indisponível", nunca 0.

#### Scenario: métrica indisponível
- **WHEN** o ADMIN consulta as métricas
- **THEN** `canceled` e `trialConversion` vêm como `{ available: false, value: null }` e a tela mostra "indisponível", não "0"

### Requirement: Fases futuras do painel de clientes
As fases "região" (#815) e "marketplaces/canais" (#817) SHALL ser tratadas como futuras: fora desta entrega, cada uma
com delta próprio.

#### Scenario: fora de escopo
- **WHEN** a entrega da fase "clientes" é revisada
- **THEN** não há rota, tela nem migration de região ou de marketplaces/canais
