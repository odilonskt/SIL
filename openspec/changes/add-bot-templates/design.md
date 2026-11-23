## Decisões

**D1. Bot pronto é dado, não código.** `BotTemplate` guarda só o que `Campaign` já sabe fazer. Nenhum fluxo novo de
publicação: ativar um bot apenas cria registros que o `CampaignQueueService` já executa. Assim os limites do plano e
o anti-banimento valem sem tocar neles.

**D2. Visibilidade.** Um usuário vê o bot se `isActive` e (`ownerUserId` é nulo ou é ele) e o tier do plano dele é
`>= minTier` (ordem `FREE < STARTER < PRO < BUSINESS < ENTERPRISE`). Bot de outro cliente, inativo ou de tier acima
responde **404**, nunca 403, para não revelar que existe.

**D3. Ativação.** `POST /bots/templates/:id/activate { connectionId, intervalMinutes?, minPrice?, maxPrice?,
minDiscountPercent?, minRating? }`. Valida, nesta ordem: assinatura ativa, visibilidade do bot, `maxActiveBots`,
conexão é do usuário, plataforma da conexão está em `enabledPlatforms` **e** em `BotTemplate.platforms`. Tudo em uma
transação: copia `body` para um `ContentTemplate` do usuário, escolhe os produtos `APPROVED` das categorias do bot
(teto de 200, mais recentes primeiro) e cria a `Campaign` `DRAFT` com `botTemplateId`. O cliente ativa a campanha pelo
fluxo atual (`PATCH /campaigns/:id/activate`). Valores do cliente só podem **apertar** o modelo: `intervalMinutes`
nunca abaixo do do modelo.

**D4. Texto gerado por bot não conta em `maxContentTemplates`.** O teto desses é `maxActiveBots`.

**D5. Contagem de bots ativos** = campanhas do usuário com `botTemplateId` não nulo e status `ACTIVE` ou `DRAFT`.
`PAUSED` e `COMPLETED` não contam, para o cliente poder trocar de bot.

**D6. Pausar sem falhar.** Limite diário da Z-API, silêncio noturno e teto mensal de publicações adiam o envio; a
campanha continua `ACTIVE` e o motivo fica no log. O comportamento atual precisa ser conferido (tasks 1.5) antes de
prometer: se hoje o limite já vira falha, o ajuste é parte desta change.

## Riscos

- Vários bots na mesma conexão Z-API dividem o mesmo teto diário, por isso o teto da Z-API é por usuário, não por bot.
- Admin cria modelo com intervalo agressivo: o intervalo mínimo da `Campaign` (5 min) e o anti-banimento continuam
  valendo; o DTO do admin usa o mesmo `@Min(5)`.
- Produto APPROVED do catálogo é compartilhado entre clientes; o bot não cria produto, só escolhe.
