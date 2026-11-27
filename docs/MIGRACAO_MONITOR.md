# Monitor de ofertas: migração, operação e extração

Tudo o que se precisa para **rodar a migration do monitor com segurança**, **trocar de provedor** e, se um dia
valer a pena, **extrair o módulo como microsserviço**. Código: `packages/backend/src/modules/offer-monitor/`. Change
OpenSpec: `openspec/changes/add-offer-monitor/`. LGPD: [LGPD_MONITOR.md](LGPD_MONITOR.md). Base de envio e limites
anti-banimento: [ZAPI_WHATSAPP_GRUPOS.md](ZAPI_WHATSAPP_GRUPOS.md).

## 1. O que o monitor faz

Lê **grupos de WhatsApp** (webhook do Omni Z-API) e **páginas de listagem** (blog de ofertas, RSS, sitemap), põe os
links de oferta numa fila curta e, a cada ciclo, publica **no máximo uma** pelo fluxo normal de posts. Os dados do produto
vêm **só das APIs oficiais de afiliado** dos providers; o **monitor** lê só listagens, nunca página de produto de loja, e
**para** no primeiro bloqueio ou CAPTCHA (BR-MON-006). A página de produto só é lida na pré-visualização do link colado pelo
usuário, em domínio permitido da loja, e só completa o que a API oficial não trouxe.

| Fonte | Como entra | O que se guarda |
|---|---|---|
| Grupo de WhatsApp | `POST /monitors/webhooks/omni/:endpointId`, assinado com HMAC | só URL e hash da oferta; **nunca** texto, nome, telefone ou LID de quem escreveu |
| Página de listagem | agendador lê a página (robots.txt, `egress-guard`, 1 site por vez) | só URL e hash |

## 2. Migration do banco

Arquivo: `packages/backend/prisma/migrations/20261118180000_offer_monitor/migration.sql`. **Aditiva**: cria 4 tipos, 4
tabelas, 8 índices e 2 colunas em `Plan` com `DEFAULT 0`. Sem `DROP`, sem reescrever linha existente, sem lock longo
(`ADD COLUMN ... NOT NULL DEFAULT` constante é instantâneo no Postgres 11+). **Nada é liberado para nenhum plano.**

| Objeto | Para quê |
|---|---|
| `OfferMonitor` | o monitor: destino, intervalo, janela, filtros, estado, falhas seguidas, último ciclo |
| `OfferMonitorSource` | fontes do monitor (`WHATSAPP_GROUP` ou `PAGE_SCAN`) e o estado de cada uma |
| `MonitorOffer` | a fila: URL, hash, estado, motivo do descarte, validade. Sem texto de terceiros |
| `OfferMonitorWebhook` | um endpoint de webhook por usuário; o segredo de assinatura vai **cifrado** |
| `Plan.maxMonitors`, `Plan.maxMonitorSources` | tetos por plano. `0` = o plano não inclui (403) |

Chaves estrangeiras com `ON DELETE CASCADE` para `User` e `SocialConnection`: apagar o usuário apaga monitores, fila e
endpoint (LGPD). Apagar uma conexão usada por monitor **ativo** é recusado com 409 (`assertConnectionNotInUse`).

### Ordem de deploy

1. **Backup/snapshot** do banco (rotina normal).
2. `yarn db:migrate` (ou `prisma migrate deploy` em produção). Esperado: `All migrations have been successfully applied`.
3. **Variáveis** (todas opcionais, com padrão seguro): ver [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md), linhas
   `MONITOR_*` e `SCAN_*`. Nenhuma é obrigatória.
4. Deploy do backend. O agendador registra sozinho dois jobs repetíveis no BullMQ (`offer-monitor-tick` a cada 60 s e
   `offer-monitor-purge` a cada 24 h; idempotente por id: várias instâncias não duplicam). **Redis é obrigatório** (fila,
   bloqueio, dedupe de entregas, portão por site).
5. Só depois, o dono define os tetos dos planos (seção 3). Até lá todo `POST /monitors` responde 403.

### Verificação pós-migração

```sql
-- 4 tabelas
SELECT table_name FROM information_schema.tables
 WHERE table_name IN ('OfferMonitor','OfferMonitorSource','MonitorOffer','OfferMonitorWebhook') ORDER BY 1;
-- colunas do plano: default 0, NOT NULL
SELECT column_name, column_default, is_nullable FROM information_schema.columns
 WHERE table_name = 'Plan' AND column_name IN ('maxMonitors','maxMonitorSources');
-- nenhum plano liberado por engano (esperado: 0 linhas)
SELECT id, name FROM "Plan" WHERE "maxMonitors" <> 0 OR "maxMonitorSources" <> 0;
```

E, com o `prisma` do pacote backend: `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
deve imprimir `This is an empty migration.` (sem deriva entre banco e schema).

### Verificado de verdade (2026-11-18)

Aplicada sobre **todas** as migrations anteriores em Postgres 16 descartável; sem deriva schema x banco; rollback e
reaplicação limpos; 23 testes de integração com banco real
(`offer-monitor.realdb.qa.spec.ts`, corrida de 2 instâncias no mesmo ciclo, cascatas e escopo do dono).
**Não** foi aplicada em staging nem produção.

### Rollback

Seguro porque nada existente depende destes objetos. Apaga **todos** os monitores e filas. Testado.

```sql
BEGIN;
DROP TABLE "MonitorOffer";
DROP TABLE "OfferMonitorSource";
DROP TABLE "OfferMonitor";
DROP TABLE "OfferMonitorWebhook";
ALTER TABLE "Plan" DROP COLUMN "maxMonitors", DROP COLUMN "maxMonitorSources";
DROP TYPE "MonitorOfferStatus";
DROP TYPE "OfferSourceStatus";
DROP TYPE "OfferSourceKind";
DROP TYPE "OfferMonitorStatus";
COMMIT;
```

Depois do rollback, remova também a linha da tabela `_prisma_migrations` com o nome `20261118180000_offer_monitor`
(ou use `prisma migrate resolve --rolled-back 20261118180000_offer_monitor`). **Rollback do código sem rollback do
banco é seguro**: as tabelas ficam sem uso. O contrário não.

## 3. Liberar o monitor por plano (decisão do dono)

Os valores são **comerciais** e **não estão no código**. Quando o dono definir, é um `UPDATE` sem novo deploy:

```sql
-- exemplo com PLACEHOLDERS: troque pelos valores decididos; confira antes: SELECT id, name FROM "Plan";
UPDATE "Plan" SET "maxMonitors" = <N>, "maxMonitorSources" = <M> WHERE name = '<nome do plano>';
```

Para voltar atrás num plano: `... SET "maxMonitors" = 0 ...` (monitores existentes **continuam** na tabela, mas o usuário
não cria novos e `PlanFeatureGuard` segue valendo para as rotas).

## 4. Teste ao vivo do Omni (ainda **não** feito)

A documentação do Omni confirma que o webhook entrega mensagens de grupo (`internal_information.group_id`), mas isso
**não foi testado ao vivo**: o canal do dono não tinha webhook. Para validar:

1. `POST /monitors/webhook` (autenticado) devolve `path` e `signingSecret` (o segredo **só aparece nessa resposta**).
2. No Omni, crie um webhook **de canal** para o canal do usuário: URL = `<URL pública da API>` + `path`, evento
   `MESSAGE_RECEIVED`, `signing: true` e o `signingSecret` recebido.
3. Crie um monitor com o grupo como fonte (`POST /monitors`, `kind: WHATSAPP_GROUP`, `groupId`).
4. Mande uma mensagem com um link de loja nesse grupo.
5. Esperado: uma linha em `MonitorOffer` (`QUEUED`) com **só** URL e hash; entregas repetidas não duplicam; mensagem de
   outro grupo e conversa individual **não** gravam nada.

O Omni não lista grupos nem dá o número de membros (`group-metadata` está "em desenvolvimento"): o usuário informa o id
do grupo, e **"quantas pessoas há no grupo" não é possível hoje**.

## 5. Operação

| Sintoma | Causa provável |
|---|---|
| `POST /monitors` → 403 "plano não inclui" | `Plan.maxMonitors = 0` (padrão da migration) ou assinatura inválida |
| 400 "intervalo abaixo do mínimo" | piso anti-banimento: `GET /monitors/limits` mostra o valor (360 s para WhatsApp com os padrões) |
| 429 nas rotas de monitor | bloqueio temporário por abuso dos limites (`MONITOR_LOCKOUT_MINUTES`); sai sozinho |
| Monitor em `PAUSED_BY_GUARD` | 3 falhas de envio seguidas; só o usuário retoma (`POST /monitors/:id/resume`) |
| Fonte `BLOCKED_BY_SITE` | robots.txt proíbe, 403/429/503 ou CAPTCHA: o scanner **parou** e não tenta de novo sozinho |
| Ofertas `DISCARDED` com `PRODUCT_UNAVAILABLE` | loja reconhecida sem consulta oficial de produto (Amazon sem credencial, lojas Awin) |
| Ofertas `DISCARDED` com `UNSUPPORTED_STORE` | domínio sem provider |
| Webhook 401 | segredo trocado no painel e não no Omni, ou relógio fora da tolerância (`MONITOR_WEBHOOK_TOLERANCE_SECONDS`) |
| Nada é publicado | janela do usuário, silêncio noturno (22h-7h no WhatsApp), teto do plano ou aquecimento; `GET /monitors/:id/dashboard` mostra `currentHold` |

## 6. Trocar de provedor (portas e adaptadores)

O domínio e os casos de uso só conhecem **portas** (`domain/monitor.ports.ts`). Cada uma tem **uma** implementação em
`infrastructure/`, ligada em `offer-monitor.module.ts`. Trocar é escrever outro adaptador e mudar o `useClass`.

| Porta | Adaptador de hoje | Trocar por |
|---|---|---|
| `WebhookEndpointRepository` + `verifyOmniSignature` (domínio) | Prisma + HMAC do Omni | outro provedor de WhatsApp (Z-API clássica, Cloud API): novo verificador e novo `parse...Message` |
| `ListingFetcher` | `HttpListingFetcher` | **busca oficial de ofertas** (seção 7), sem mexer em política nem em casos de uso |
| `OfferFactsGateway` | providers oficiais (`validateProductUrl`) | feed de produtos (Awin Product API), Creators API da Amazon |
| `AffiliateLinkGateway` | `AffiliateLinksService` | link por credencial do usuário (seção 8) |
| `OfferPublisher` | `SalesPostsService` | chamada HTTP ao serviço de posts |
| `MonitorRepository`, `OfferRepository` | Prisma | outro banco |
| `AbuseLedger`, `DeliveryLedger`, `IngestLimiter`, `ScanHostGate` | Redis | outro armazenamento |
| `PlanLimitsGateway`, `ConnectionGateway`, `RiskConsent`, `MonitorAudit` | `PlanAccessService`, Prisma, `ZapiAccessService` | chamadas ao serviço dono de cada dado |
| `MonitorPolicySource` | variáveis `MONITOR_*`/`SCAN_*` + `ZAPI_*` | serviço de configuração |

## 7. Caminho oficial de descoberta (migração futura)

Hoje a descoberta vem de grupo e de página de listagem. O caminho **oficial** é a busca de ofertas pela API de cada
programa, como adaptador novo da fonte. Levantamento de 2026-11-18 (fontes oficiais e de terceiros; **confirmar cada
ponto na documentação oficial antes de implementar**):

| Loja | API oficial de descoberta | Observação |
|---|---|---|
| Shopee | `productOfferV2` no GraphQL de afiliados (mesmo endpoint que o provider já usa) | esquema só visível no painel após aprovação do programa |
| AliExpress | `aliexpress.affiliate.product.query` e `...hotproduct.query` (mesmo gateway do provider) | confirmar nome em developers.aliexpress.com |
| Mercado Livre | `GET /sites/MLB/search` | confirmar se exige token e as regras de afiliado |
| Awin (Magalu, Americanas, Netshoes etc.) | Publisher Product API (feeds enriquecidos, JSON Lines) | só feeds "enhanced"; chave própria |
| Amazon | **Creators API** (OAuth 2.0). A PA-API 5 foi descontinuada em 2026 | o provider atual só acrescenta a tag; busca exige credencial nova |

## 8. Pré-requisitos antes de vender o monitor

1. **Comissão do usuário (BR-MKT-002).** Hoje o link de **Shopee e Rakuten** é gerado com a credencial **da plataforma**
   e a tag do usuário é ignorada: a comissão iria para a plataforma. O monitor **amplifica** isso (publica sozinho). O
   caminho oficial é cada afiliado usar o **próprio** Open API da Shopee (App ID e Secret pedidos na Central de Ajuda da
   Shopee, o que o próprio tutorial público do concorrente descreve). Precisa de decisão e de uma change própria
   (credencial por usuário em `MarketplaceTag`).
2. **Dados de produto.** Só Shopee, AliExpress, Mercado Livre, eBay, Etsy, JD e Rakuten têm consulta oficial. Amazon
   (sem credencial da Creators API) e lojas Awin (Magalu etc.) caem em `PRODUCT_UNAVAILABLE` e **não publicam**.
3. **Tetos por plano** (seção 3) e **revisão de advogado** de [LGPD_MONITOR.md](LGPD_MONITOR.md) e da seção 13 de `/terms`.
4. **Teste ao vivo** do webhook (seção 4) e do envio ao grupo.
5. **Tela do usuário** (`/monitor`): esta entrega é só backend.

## 9. Extração para microsserviço

O módulo foi desenhado para poder virar um serviço **sem reescrever regra**. Hoje roda no monolito; nada abaixo é
necessário agora, é o mapa para quando for.

### O que já está pronto

- **Fronteira testada.** `architecture.spec.ts` falha se `domain/` ou `application/` importarem outro módulo, `infrastructure/`
  ou `presentation/`. Os únicos pontos de contato compartilhados são 2 funções puras (`timing-safe-equal`, `egress-guard`),
  que viram biblioteca ou são copiadas.
- **Todo acoplamento com o monolito passa por uma porta** (seção 6). Hoje cada uma é uma chamada em memória.
- **Dados próprios.** Só 4 tabelas, usadas **apenas** por este módulo (a única leitura de fora é `assertConnectionNotInUse`, ver "costuras").
- **Contrato HTTP estável**: `/monitors/*` e o webhook. O frontend e o Omni não saberiam a diferença.
- **Execução assíncrona isolada**: o agendador e o processador (`offer-monitor.scheduler.ts`) são classes separadas do HTTP e
  os jobs são **idempotentes** (ciclo reivindicado por trava otimista, leitura por portão por site), então podem rodar
  em outro processo.

### Costuras que mudam ao extrair

| Costura | Hoje (monolito) | No microsserviço |
|---|---|---|
| Plano e conta | `PlanAccessLimitsGateway` → `PlanAccessService` | cliente HTTP do serviço de planos (cache curto) |
| Destino | `PrismaConnectionGateway` lê `SocialConnection` | API do serviço de canais (o segredo **continua** só lá) |
| Publicar | `SalesPostOfferPublisher` → `SalesPostsService` | `POST` ao serviço de posts (ou mensagem numa fila), com chave de idempotência por oferta |
| Link de afiliado | `AffiliateLinksGateway` | `POST` ao serviço de links |
| Dados do produto | `ProviderOfferFactsGateway` | `GET` ao serviço de marketplaces |
| Termo de risco | `ZapiRiskConsent` | API do serviço Z-API |
| Cadência de envio | `EnvMonitorPolicySource.send()` lê `ZapiPolicyProvider` | `GET` da política ao serviço de envio |
| Auditoria | `PrismaMonitorAudit` grava em `AuditLog` | evento para o serviço de auditoria |
| **Chaves estrangeiras** | `OfferMonitor.userId` e `.destinationConnectionId` com FK e `CASCADE` | **remover as FKs** e assinar eventos `user.deleted` e `connection.deleted` para apagar monitores (hoje o banco faz isso) |
| Bloqueio de conexão em uso | `assertConnectionNotInUse` conta `OfferMonitor` direto (**dependência inversa**) | o serviço de canais passa a **perguntar** ao monitor (`GET /monitors/in-use?connectionId=`) ou ouvir `monitor.created/paused` |
| Fila | BullMQ no mesmo Redis | pode manter; use um prefixo de fila próprio |

### Como subir só o worker

1. Um ponto de entrada novo (`worker.ts`) com `NestFactory.createApplicationContext` que carrega só `OfferMonitorModule`
   e suas dependências, **sem** HTTP.
2. Nas instâncias de API, o `OfferMonitorProcessor` não deve consumir: hoje ele sobe junto com o módulo (ver
   `OfferMonitorModule`). Ao separar, mova `OfferMonitorScheduler` e `OfferMonitorProcessor` para um módulo
   `OfferMonitorWorkerModule` importado só pelo `worker.ts`.
3. O webhook do Omni segue na API (precisa ser HTTP público); ele só **grava** URL e hash, então é leve.

### Riscos de extrair (para decidir se vale a pena)

- Latência e falha de rede onde hoje é chamada em memória: cada porta precisa de **timeout, retry e circuit breaker**.
- Consistência: `markPublished` e o post deixam de estar na mesma transação; use a chave de idempotência por oferta.
- Custo operacional (deploy, observabilidade, contrato versionado) para um módulo que hoje cabe no monolito.
- Recomendação: **só extrair se o volume de webhook ou de scanner competir com a API por CPU/Redis**. Antes disso, o worker
  em processo separado (acima) já resolve 90% do isolamento sem os riscos.

## 10. Limitações conhecidas desta entrega

- Sem tela do usuário (`/monitor`); só API.
- Fonte "busca de ofertas por categoria na loja" **não existe**: os providers só recebem uma URL (`MarketplaceProvider`
  tem `generateAffiliateLink` e `validateProductUrl`). Categoria de produto também não existe em `ProductData`, por isso o
  filtro é por **palavras-chave no título** e por loja, não por categoria.
- Sem melhor horário por IA; o horário é a janela do usuário cortada pelo silêncio noturno.
- Sem contagem de membros do grupo (o Omni não expõe).
- Descoberta é só passiva e só do grupo informado; o monitor **nunca** envia nada ao grupo de origem.
- `egress-guard` checa o DNS antes do `fetch` (limitação conhecida de rebinding, documentada no próprio arquivo).
