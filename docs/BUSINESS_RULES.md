# SIL: regras de negócio

Fonte única do "por quê" e do "o quê" do produto. Leia antes de especificar ou mudar qualquer fluxo. Código e issues
se alinham a este doc; se divergirem, corrija um dos dois. Backlog por versão: [MVP_BACKLOG.md](MVP_BACKLOG.md).

## Produto

**SIL** é um SaaS que centraliza e automatiza o marketing de afiliados: o afiliado cadastra produtos de marketplaces,
gera links por integração oficial, cria conteúdo e campanhas, agenda publicações em vários canais e acompanha cliques e
métricas. (O repositório ainda se chama `projeto-feedback-prod` e docs antigos dizem "Feedback Pro"/"Automação de
Afiliados"; o nome do produto é SIL.)

**Pitch:** ajudamos afiliados independentes, produtores de conteúdo e pequenos vendedores a divulgar mais produtos, em
mais canais e com menos esforço, centralizando e automatizando criação, agendamento e distribuição de campanhas por
integrações oficiais, reduzindo o trabalho manual, a fragmentação das informações e a dificuldade de manter divulgação
constante.

**Público inicial:** afiliado independente que divulga produtos de marketplaces (Shopee, Amazon, Mercado Livre etc.)
em grupos e redes. Influenciadores e pequenas lojas vêm depois.

## Dores, ganhos e onde estão no código

| Dor do cliente | O que o SIL faz | Módulo (`packages/backend/src/modules/`) |
|---|---|---|
| 1. Trabalho manual e repetitivo (pesquisar, link, template, texto, copiar e colar) | Produtos, links oficiais, templates, IA de copy, cupons | `products`, `affiliate-links`, `marketplace`, `content`, `coupons` |
| 2. Divulgação inconsistente (depende do esforço diário) | Campanhas, agendamento, fila e envio automático ou com aprovação | `campaigns`, `automation` (`SalesPost`, publishers, `AUTOMATIC`/`SEMI_AUTOMATIC`/`MANUAL`) |
| 3. Falta de centralização e controle | Painel único, cliques por link, métricas | `analytics`, `affiliate-links` (`/r/:id`), `activity` |

Ganhos: economia de tempo, consistência e alcance, decisão baseada em resultado (cliques e publicações).
Prioridade de produto: **1 tempo, 2 consistência, 3 gestão**.

## Regras que nunca mudam

1. **API oficial primeiro.** Marketplace e canal usam a API oficial sempre que ela existe; sem contornar limite. Se
   a API não permite, o produto **declara o limite** (e oferece modo assistido quando existir) em vez de fingir que
   publicou. Exceção do dono: WhatsApp em grupos por QR Code com Baileys (módulo `zapi`), com opt-in, termo de risco e
   limites anti-banimento que o cliente não desliga ([ZAPI_WHATSAPP_GRUPOS.md](ZAPI_WHATSAPP_GRUPOS.md)). Os limites
   reduzem o risco de banimento do número; não o eliminam, e o produto não promete o contrário.
2. **Sem spam nem fraude.** Nada de envio em massa não solicitado, contas falsas, bypass de CAPTCHA ou rate limit,
   fraude de clique, avaliação falsa.
3. **Não prometer resultado.** O SIL organiza e otimiza divulgações; **não garante vendas nem comissões** e **não
   calcula nem paga comissão**. Nada de número, depoimento ou evento fictício em landing, painel ou e-mail
   (issues #130, #135). "Usos" de cupom = cliques nos links ligados a ele.
4. **Transparência.** Posts com link de afiliado levam o aviso "link de afiliado".
5. **Dono dos dados.** Todo recurso é escopado por `userId` no servidor; papel e plano nunca vêm do cliente.
6. **Plano e limites** passam por `PlanAccessService` (tiers `FREE`, `STARTER`, `PRO`, `BUSINESS`, `ENTERPRISE`).
   Cota de publicações é atômica e não conta rascunho.
7. **Modos de aprovação** de campanha: `AUTOMATIC`, `SEMI_AUTOMATIC` (rascunho que o usuário aprova), `MANUAL`.
   Um post só sai de `DRAFT`/`SCHEDULED` para `SENT`/`FAILED`/`CANCELED` pelas transições de
   `sales-post-transitions.ts`.

## Canais (enum `SocialPlatform`)

Todos os canais do enum estão no escopo do produto. Cada um publica **só** o que a API oficial permite:

| Canal | O que o publisher faz hoje | Limite declarado |
|---|---|---|
| `TELEGRAM`, `DISCORD` | Bot/webhook oficial no canal ou grupo em que o bot foi adicionado | Precisa de bot adicionado; Discord valida URL do webhook (#97) |
| `WHATSAPP` | Cloud API para **um destinatário** por conexão | Grupos não existem na API oficial; modo assistido (mensagem pronta + `wa.me`) em #176 |
| `INSTAGRAM`, `X` | Publicação pela API oficial (X: OAuth 1.0a, escrita exige user context) | Escopos e limites por conta; auditar em #240 |
| `TIKTOK_SHOP` | Só gera link de promoção de produto liberado ao criador | **Não** publica conteúdo livre; nunca anexar a campanha |
| `POSTIZ` | Ponte para as redes conectadas no Postiz do usuário | Depende do schema de cada rede no Postiz |
| `WECHAT` | Rascunho/publicação de Official Account | Capa precisa de `media_id` já enviado pelo usuário |
| `WEIBO`, `VK`, `LINE` | `statuses/share`, `wall.post`, broadcast a seguidores | VK só anexa foto já enviada ao VK; LINE envia a todos os seguidores |
| `NOTION` | Cria página na página-pai do usuário | Não é rede social |
| `SAAS_FEED` | Feed interno do SIL | — |

Publisher novo ou mudança de limite: atualizar esta tabela.

## Fora do v1 (decisão de lançamento)

i18n em 7 idiomas e e-mail em massa/marketing, conta compartilhada e IAM, extensão de navegador, bio pública, webhooks de
saída, SEO e blog, ferramentas grátis, indicação com comissão recorrente, fiscal (NF-e), painéis admin avançados.
Ficam em v2/v3 em [MVP_BACKLOG.md](MVP_BACKLOG.md).

## Hipóteses ainda não validadas

As dores acima partem de observação, não de entrevista. Antes de investir em v2: conversar com 5 a 10 afiliados e
confirmar (a) qual etapa mais consome tempo (criar conteúdo, distribuir ou gerenciar), (b) que ferramentas já usam,
(c) quanto pagariam. Esses pesos podem mudar a ordem do backlog.

## Cupons e indicação

Regras em [AFFILIATE_COUPONS.md](AFFILIATE_COUPONS.md).
