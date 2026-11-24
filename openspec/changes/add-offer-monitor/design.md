## Limites anti-banimento (o ponto central)

Dois pontos de ban existem: **o que o número envia** (maior risco) e **o que o número/instância lê**. O monitor limita
os dois e **não duplica** a política de envio: chama o `ZapiSendService` e herda silêncio, intervalo, aquecimento, teto
por hora e teto do plano. Quando o envio é segurado, o monitor **adia ou descarta**, nunca contorna.

### 1. Envio (destino WhatsApp) — herdado de `send-policy.ts`, valores padrão

| Limite | Padrão | Efeito no monitor |
|---|---|---|
| Silêncio 22h–7h (Brasília) | fixo | monitor não publica; a janela escolhida pelo usuário é **cortada** pelo silêncio |
| Intervalo entre envios do canal | 90 s + jitter 0–60 s | publicações espaçadas, nunca em rajada |
| Teto por hora por canal | 10 | define o piso do intervalo (abaixo) |
| Aquecimento | 10 envios/dia nos 3 primeiros dias | monitor de número novo roda mais devagar |
| Teto diário do plano | `Plan.maxZapiSendsPerDay` | envio acima disso é descartado, com motivo |

**Piso do intervalo do monitor** = `max(ZAPI_MIN_GAP_SECONDS + ZAPI_GAP_JITTER_SECONDS, ceil(3600 / ZAPI_HOURLY_CAP))`
= `max(150 s, 360 s)` = **6 minutos** com os padrões. O exemplo "a cada 5 min" da referência (12 envios/h) **estouraria**
o teto de 10/h; aqui a tela e a API **recusam** intervalo menor que o piso (400 com o piso na mensagem). O piso é
calculado do ambiente, nunca fixo no código, então mudar `ZAPI_HOURLY_CAP` muda o piso junto.

### 2. Cadência do monitor (nosso lado, vale para todo destino)

- Cada monitor publica **no máximo 1 oferta por tick**. Ofertas a mais ficam numa **fila curta** (`MONITOR_QUEUE_MAX`,
  padrão 20) com validade (`MONITOR_OFFER_TTL_MINUTES`, padrão 120); a mais antiga é **descartada** ao encher ou vencer.
  Promoção velha não vira post tarde.
- **Deduplicação**: a mesma oferta (hash da URL normalizada, sem rastreadores) **não** sai de novo para o mesmo destino
  por `MONITOR_DEDUPE_HOURS` (padrão 24). Reusa BR-PUB-002 (post duplicado = spam e ban). Repetida é **ignorada na
  entrada**, sem gravar linha (grupo que repete o mesmo link 100 vezes não enche a tabela).
- **Teto por usuário** de monitores ativos e de destinos (`Plan.maxMonitors`, do dono) e de publicações por dia somando
  todos os monitores dele (conta no mesmo `maxZapiSendsPerDay` quando o destino é WhatsApp).
- **Disjuntor**: 3 falhas seguidas de envio (instância caiu, número bloqueado, 4xx) **pausam** o monitor, marcam
  `PAUSED_BY_GUARD` e avisam o usuário. Só o usuário retoma. Sinal de ban não é insistido.
- Mudar conta/monitor depressa não burla: o teto é por **canal**, não por monitor.

### 2b. Trava por abuso (bloqueio)

- Cada violação de limite do **usuário** (tentar intervalo abaixo do piso, estourar teto de monitores) soma numa janela. Com `MONITOR_ABUSE_STRIKES` (padrão 5) em `MONITOR_ABUSE_WINDOW_MINUTES` (padrão 60),
  o usuário fica **bloqueado** por `MONITOR_LOCKOUT_MINUTES` (padrão 60): a API de monitores responde 429 e os ciclos
  dele são pulados. É um estado **derivado** (chave no Redis com validade, sem coluna no banco): sai sozinho no prazo e os
  monitores seguem como estavam. Registra `AuditLog` (`MONITOR_LOCKED_OUT`).
- O bloqueio é por **usuário** (a identidade que responde pelo número); o limite por IP já é global
  (`ThrottlerGuard`) e não é reimplementado.

### 3. Leitura do grupo de origem (WhatsApp)

- Só o grupo que o usuário informou, só pelo canal dele. Teto de grupos de origem por monitor
  (`MONITOR_MAX_SOURCE_GROUPS`, padrão 3) e por plano (`Plan.maxMonitorSources`).
- **Passivo**: processa mensagens que chegam por webhook (`MESSAGE_RECEIVED`); não faz polling, não entra em grupo,
  não responde, não reage, não envia nada ao grupo de origem.
- **Descarta antes de gravar**: o webhook chega com **todas** as mensagens do número (outros grupos e conversas
  privadas). O handler olha `internal_information.group_id`, compara com os grupos de origem cadastrados e **descarta
  na hora** o que não for de grupo-fonte; mensagem individual nunca é lida além do campo de grupo.
- **Autenticidade e entrega** (docs.omni): valida `x-webhook-signature` (HMAC-SHA256 sobre
  `{t}\n{topic}\n{partition}\n{offset}\n{corpo}`, corpo descomprimido, comparação em tempo constante com
  `timing-safe-equal.ts`, tolerância de relógio de `MONITOR_WEBHOOK_TOLERANCE_SECONDS`, padrão 300); responde 2xx em
  menos de 5 s e processa depois (fila); deduplica por 24 h pela chave de idempotência (que entra na assinatura), por endpoint, e **não** pelo `x-webhook-delivery-id`, que não é assinado; não confia na ordem.
- Taxa de processamento limitada por grupo (`MONITOR_INGEST_PER_MINUTE`, padrão 30): excesso é ignorado, não enfileirado.
- Extrai **só URLs** de lojas suportadas. Guarda URL + hash da mensagem. **Nunca** texto, autor ou número (LGPD).
- Destino igual à origem é recusado (laço: o monitor republicaria o que ele mesmo postou).

### 4. Scanner de página (conceito oficial: não dá motivo para CAPTCHA)

Pedido do dono: usar o caminho oficial para não esbarrar em CAPTCHA de marketplace e e-commerce. O CAPTCHA é a
resposta da loja a tráfego automatizado em **página de produto**; o desenho evita esse tráfego em vez de tentar passar
por ele.

- **O scanner nunca pede página de produto de loja.** Ele lê só a página de **listagem** que o usuário informou (blog
  de ofertas, página de cupons, feed RSS/Atom, sitemap) e extrai os **links**. Título, preço e preço original vêm dos
  providers, isto é, das **APIs oficiais de afiliado** (`validateProductUrl`: Shopee `open-api.affiliate.shopee.com.br`,
  AliExpress `api-sg.aliexpress.com`, Mercado Livre `api.mercadolibre.com`, eBay Browse, Awin). Sem dado oficial, a
  oferta é descartada (`PRODUCT_UNAVAILABLE`), nunca raspada da página da loja.
- **Sem navegador e sem JavaScript**: só `GET` simples com `fetchWithTimeout`; nada de headless, de rotação de IP, de
  cookie de sessão do usuário nem de resolução de CAPTCHA.
- **Boa cidadania**: `User-Agent` identificado do SIL, `robots.txt` respeitado, `Retry-After` obedecido, limite por URL
  (`SCAN_MIN_INTERVAL_MINUTES`, padrão 15) e por host (`SCAN_HOST_MIN_GAP_SECONDS`, padrão 10), tamanho máximo da
  resposta (`SCAN_MAX_BYTES`, padrão 2 MB), `egress-guard` com redirect revalidado a cada salto.
- **Primeiro sinal de bloqueio, para**: 403, 429, 503 com `Retry-After`, ou corpo de desafio (CAPTCHA, "verifique que
  você é humano", Cloudflare challenge) → a URL vai para `BLOCKED_BY_SITE` e o usuário é avisado. Não há segunda
  tentativa automática: o usuário decide.
- Links encurtados (amzn.to, shope.ee etc.) são resolvidos por `GET` com `redirect: manual` e `egress-guard`, no máximo
  3 saltos, só para descobrir a loja; a página final da loja **não** é baixada.
- Link que não vira afiliado pelo caminho oficial não é publicado. Desconto mínimo calculado de `ProductData.price` e
  `originalPrice`; sem os dois, a oferta **não passa** no filtro de desconto.

#### Caminho oficial de descoberta (migração futura, fora desta entrega)

Hoje a descoberta vem de grupo de WhatsApp e de páginas de listagem. O caminho **oficial** é a busca de ofertas pela
API de cada programa, como adaptador novo da porta `OfferSourcePort`, sem tocar em política, casos de uso nem banco.
Levantamento de 2026-11-18 (fontes oficiais e de terceiros; **confirmar cada ponto na documentação oficial antes de
implementar**, o que está em `docs/MIGRACAO_MONITOR.md`):

| Loja | API oficial de descoberta | Observação |
|---|---|---|
| Shopee | `productOfferV2` no GraphQL de afiliados (mesmo endpoint que o provider já usa) | esquema só visível no painel após aprovação do programa |
| AliExpress | `aliexpress.affiliate.product.query` e `...hotproduct.query` (mesmo gateway do provider) | confirmar nome em developers.aliexpress.com |
| Mercado Livre | `GET /sites/MLB/search` (Items e buscas) | confirmar se exige token e as regras de afiliado |
| Awin (Magalu, Americanas, Netshoes etc.) | Publisher Product API (feeds enriquecidos, JSON Lines) | só feeds "enhanced"; chave própria |
| Amazon | **Creators API** (OAuth 2.0). A PA-API 5 foi descontinuada em 2026 (30/04 ou 15/05, as páginas divergem) | o provider atual só acrescenta a tag à URL; busca exige credencial nova |

## Segurança e LGPD (pesquisa de 2026-11-18)

- **Minimização (art. 6º, III, LGPD)**: só URL e hash; nada de texto, nome, telefone ou LID de quem escreveu. O
  telefone do remetente chega no webhook e é **descartado em memória** (nunca vai a log, banco, fila nem erro).
- **Finalidade e base legal**: legítimo interesse do usuário-controlador; a ANPD recomenda formalizar o teste de
  balanceamento. Entregável da change: `docs/LGPD_MONITOR.md` com finalidade, dados tratados, retenção e o teste de
  balanceamento, **para revisão de advogado** (não substitui). Dado sensível não é tratado porque o texto não é lido
  além da extração de URL.
- **Retenção curta** (`MONITOR_OFFER_RETENTION_DAYS`, 30) e exclusão em cascata ao apagar o monitor.
- **Webhook**: HMAC, tolerância de relógio, dedupe, tamanho máximo de corpo, sem eco do corpo em erro.
- **SSRF e egress**: scanner e `validateProductUrl` só por `egress-guard`; redirect revalidado.
- **Credencial**: o segredo do webhook (`signing secret`) é cifrado como as outras credenciais e nunca volta em resposta.
- **Opt-in** com o termo de risco da Z-API e aviso de LGPD antes de ativar fonte de grupo.

## Modelo de dados (migration nova; nunca editar migration existente)

- `OfferMonitor`: `id, userId, name, status (ACTIVE|PAUSED|PAUSED_BY_GUARD), destinationConnectionId, intervalSeconds,
  windowStartHour, windowEndHour, minDiscountPct, categories[], keywords[], stores[], createdAt, updatedAt`.
- `OfferMonitorSource`: `monitorId, kind (WHATSAPP_GROUP|PAGE_SCAN), connectionId?, groupId?, url?, status,
  lastRunAt, lastError`. `url` e `groupId` com teto de tamanho; índice por `monitorId`.
- `MonitorOffer`: `monitorId, dedupeHash, url, status (QUEUED|PUBLISHED|DISCARDED), discardReason, expiresAt` — sem
  texto de mensagem. Retenção curta via `data-retention` (`MONITOR_OFFER_RETENTION_DAYS`, padrão 30).
- Colunas de plano: `Plan.maxMonitors`, `Plan.maxMonitorSources`, migration entra com 0 (nada liberado até o dono
  definir; sem valor comercial no código).

## Prontidão para migração (banco e provedor)

Pedido do dono: deixar tudo pronto e documentado para a hora de migrar.

- **Banco**: a migration é aditiva (tabelas e colunas novas, `Plan.maxMonitors`/`maxMonitorSources` com `DEFAULT 0`),
  sem `DROP`, sem reescrever linha existente e sem lock longo. Entregável: `docs/MIGRACAO_MONITOR.md` com a ordem de
  deploy, o SQL esperado, a verificação pós-migração (consultas), o **rollback** (drop das tabelas novas e das duas
  colunas, seguro porque nada existente depende delas) e o que fazer com os planos (o dono define os tetos depois,
  por `UPDATE` documentado, sem novo deploy).
- **Variáveis**: toda `MONITOR_*` e `SCAN_*` entra em `env.schema.ts`, `.env.example` e `docs/ENVIRONMENT_VARIABLES.md`
  no mesmo PR, com padrão seguro.
- **Provedor**: o domínio só conhece **portas** (`OfferSourcePort`, `OfferPublisherPort`, `WebhookVerifierPort`,
  `PageFetcherPort`, `MonitorClock`). Omni/Z-API, Telegram, Discord e o scanner são adaptadores de
  `infrastructure/`. Trocar de Omni para Z-API clássica, ou para a API oficial da Meta, é trocar o adaptador e o
  verificador de assinatura, sem tocar em política, casos de uso nem banco. Documentado em `docs/MIGRACAO_MONITOR.md`.

## Backend

Módulo `offer-monitor` (DDD leve como `zapi`: `domain` com a política pura, `application`, `infrastructure`,
`presentation`). Execução em **BullMQ** (job repetível por monitor, idempotente por `monitorId + tick`). Política em
função pura com relógio injetável, testada sem Redis. `userId` sempre do token; destino e origem validados por
`where: { userId }`. Variáveis novas em `config/env.schema.ts`. Rotas em `/monitors` (Swagger tag `monitors`),
`PlanFeatureGuard` + `assertUserActive`. Sem `credential` em resposta.

## Frontend

Rota `/monitor` com o assistente em 4 passos (origem, destino, lojas, filtros) e o passo de horário/intervalo; o campo
de intervalo mostra o **piso** vindo de `GET /monitors/limits` (nunca calculado no cliente). Dashboard com cartões de
status, limite do plano (usado/total), lista de ofertas e "por que foi segurado". Aviso de risco do WhatsApp (o mesmo do
termo da Z-API) antes de ativar fonte de grupo. Textos nos 7 idiomas; estados vazio/carregando/erro reais.

## Riscos

- **Risco de ban não zera.** Tudo reduz, nada elimina (mesmo texto do doc da Z-API). A tela diz isso.
- **Leitura de grupo depende do Omni** (pergunta aberta 1). Pode não existir.
- **Scraping**: lojas podem bloquear; o produto para em vez de burlar. Termos de uso de cada loja não foram revisados.
- **LGPD**: mensagens de terceiros. Mitigado por não guardar texto/autor; ainda precisa de advogado.
- **Laço/amplificação**: monitor lendo grupo que outro monitor posta. Mitigado por origem ≠ destino e dedupe por hash.
