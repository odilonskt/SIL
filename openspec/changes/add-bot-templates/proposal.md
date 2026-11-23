## Why

Hoje o cliente monta tudo sozinho: conecta o canal, cria um template de texto, escolhe produtos e configura a
campanha. Para o dono vender automação de divulgação de links de afiliado em grupos de WhatsApp, o cliente precisa de
um caminho curto: **escolher um bot pronto, ler o QR Code com o próprio número e escolher o grupo**, e a automação
trabalha dentro do teto do plano. O admin precisa criar esses bots (genéricos do SIL ou feitos para um cliente) sem
programar.

## What Changes

- **`BotTemplate` ("bot pronto")**: modelo de campanha (texto, categorias de produto, filtros de preço/desconto/nota,
  intervalo, modo de aprovação). `ownerUserId` nulo = **bot genérico do SIL**; preenchido = **bot personalizado**,
  visível só para esse cliente. `minTier` define a partir de qual plano o bot aparece.
- **Rotas do cliente** em `/bots/templates`: listar os bots que o plano e a conta enxergam; ativar um bot numa conexão
  do próprio cliente, o que cria `ContentTemplate` + `Campaign` normais (com `Campaign.botTemplateId`).
- **Rotas do admin** em `/admin/bot-templates`: criar, editar, ativar/desativar e remover modelos (só `ADMIN`).
- **Teto por plano**: `Plan.maxActiveBots` (default 0) limita quantos bots prontos o usuário mantém ativos. O bot
  respeita também `enabledPlatforms` e, na Z-API, `maxZapiSendsPerDay` e os limites anti-banimento, que já existem e
  **não são alterados**.
- Chegar ao teto de envios **pausa sem falhar**: a campanha não vira `FAILED` por limite de plano ou anti-banimento.
- Schema: `BotTemplate`, `Campaign.botTemplateId`, `Plan.maxActiveBots`, migration nova.

## Relação com outras changes

- **`add-bots-crm`** cuida de **quem é dono do canal** (`SocialConnection`): o admin atribui um bot ou libera uma vaga.
  Esta change cuida de **o que o bot publica** (a campanha). São independentes: esta só exige que a conexão seja do
  próprio usuário, venha ela de uma vaga do CRM ou do cadastro direto.
- **Conflito a decidir (dono)**: `add-bots-crm` pergunta se bot entregue pelo admin conta no teto do plano. Aqui,
  `maxActiveBots` conta **campanhas de bot pronto**, não conexões, então as duas regras não se somam por engano; mas
  o dono precisa confirmar que quer dois tetos distintos (conexões × bots prontos ativos).
- **Issue #478** (várias plataformas por campanha, com ritmo por canal): esta change usa uma conexão por ativação e
  não antecipa a #478.

## Regras de negócio

Toca em BR-CHAN-013 (plataformas por plano), BR-CHAN-015 (conexões por plano), BR-CHAN-016 e BR-CHAN-017 (Z-API:
declaração e anti-banimento, **sem alteração**). Cria regras novas em `docs/business-rules/CAMPAIGNS.md` e no
catálogo no mesmo PR da implementação (task 1.8).

## Fora de escopo

- Bot que **responde** mensagens em grupos (risco de banimento e produto diferente).
- Telas (admin, galeria do cliente, análise por bot): issues de frontend separadas.
- Valores de `maxActiveBots` por plano: decisão do dono (a migration não libera nada).
- Qualquer mudança na API oficial do WhatsApp (`WHATSAPP`), no modo assistido ou nos limites da Z-API.

## Impact

Backend: novo módulo `modules/bot-templates/`; `CampaignsService` ganha um ponto de criação reutilizável;
`PlanAccessService` ganha `assertCanActivateBot`; `schema.prisma` e uma migration. Nenhuma rota existente muda.
