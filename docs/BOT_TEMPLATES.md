# Bots prontos (#578)

Change: `openspec/changes/add-bot-templates/`. Código: `packages/backend/src/modules/bot-templates/`.

Um bot pronto (`BotTemplate`) é só dado: texto, categorias, plataformas, `minTier` e filtros. Ativar cria registros que
o fluxo de campanhas já executa, então limites de plano e anti-banimento continuam valendo sem código novo.

## Rotas

| Rota | Quem | O que faz |
| --- | --- | --- |
| `GET /bots/templates` | cliente | Bots visíveis (BR-CAMP-024) |
| `GET /bots/templates/:id` | cliente | Um bot; alheio, inativo ou de tier acima = 404 |
| `POST /bots/templates/:id/activate` | cliente | `{ connectionId, intervalMinutes?, minPrice?, maxPrice?, minDiscountPercent?, minRating? }` |
| `GET /analytics/bots?period=weekly\|monthly`, `GET /analytics/bots/:id` | cliente | Análise por bot ativado: `campaigns`, `sent`, `clicks`, `clicksPerSent` (cliques por envio, não é CTR nem conversão) e `topProducts` (até 3); bot sem campanha do usuário = 404 (BR-ANLT-014, #581) |
| `GET/POST /admin/bot-templates`, `PATCH/DELETE /admin/bot-templates/:id` | `ADMIN` | CRUD do modelo (`intervalMinutes >= 5`) |

`GET /admin/bot-templates` aceita filtros opcionais na query string (valor inválido = 400; sem query, lista tudo até o
teto): `kind=generic|custom` (sem dono = catálogo, com dono = personalizado), `isActive=true|false` e
`minTier=FREE|STARTER|PRO`. Cada item traz `ownerUserId` e `owner: { id, name } | null` (nunca o e-mail do dono).

## Ativação

1. Assinatura válida (403), bot visível (404), filtros só apertam o modelo (400, BR-CAMP-026).
2. Numa transação: `PlanAccessService.assertCanActivateBot` (teto `maxActiveBots`, 403, BR-CAMP-025), conexão do
   usuário (404), plataforma no plano (`assertCanUsePlatform`) e no bot (403), produtos `APPROVED` das categorias
   (até 200, mais recentes; nenhum = **422**).
3. Cria `ContentTemplate` (não conta em `maxContentTemplates`) e `Campaign` `DRAFT` com `botTemplateId`. O cliente
   liga pelo fluxo normal: `PATCH /campaigns/:id/activate`.

Conta como bot ativo: campanha com `botTemplateId` em `ACTIVE` ou `DRAFT`. Pausar libera a vaga.
`Plan.maxActiveBots` nasce 0 em todo plano: os valores comerciais são decisão do dono.

## Limites durante o envio (D6)

Nenhum caminho do `runOnce` grava `Campaign.status`: teto mensal faz o job falhar com 403 antes de criar post; silêncio
noturno e teto diário da Z-API fazem só o post daquele envio ficar `FAILED` com o motivo. A campanha segue `ACTIVE`
(teste em `campaigns.service.spec.ts`, bloco "limites não derrubam a campanha").
