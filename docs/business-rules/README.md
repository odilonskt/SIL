# Regras de negócio do SIL

O SIL é um SaaS de automação de marketing de afiliados (não é um app de feedback; o nome do repositório e docs
antigos estão desatualizados). Esta pasta registra **o que o código faz hoje**, o que falta e o que contradiz o que
foi documentado antes. Levantamento feito em 2026-11-06 sobre `origin/develop`, comparando docs, código, schema e
testes. Nenhuma regra aqui foi inventada: quando falta decisão, ela aparece como **Dúvida para decisão humana**.

Comece pelo [catálogo](BUSINESS_RULES_CATALOG.md): uma linha por regra, com status, evidência, prioridade e a lista
de regras que pedem mudança de comportamento (**Candidatas a OpenSpec**).

## Arquivos

| Arquivo | Prefixo | Domínio |
|---|---|---|
| [BUSINESS_RULES_CATALOG.md](BUSINESS_RULES_CATALOG.md) | todos | Catálogo, resumo por status, candidatas a OpenSpec |
| [AUTHENTICATION.md](AUTHENTICATION.md) | BR-AUTH | Cadastro, login, sessão, senha, 2FA, login social |
| [USERS_AND_PERMISSIONS.md](USERS_AND_PERMISSIONS.md) | BR-USER | Papéis, dono dos dados, desativação, chaves de API, suporte |
| [MARKETPLACES.md](MARKETPLACES.md) | BR-MKT | Lojas (providers), ID de afiliado por loja, catálogo de produtos e categorias |
| [AFFILIATE_LINKS.md](AFFILIATE_LINKS.md) | BR-LINK | Gerar link, redirecionar `/r/:id`, registrar clique |
| [CAMPAIGNS.md](CAMPAIGNS.md) | BR-CAMP | Campanhas recorrentes: escolha de oferta, agendamento, modos de aprovação |
| [CONTENT.md](CONTENT.md) | BR-CONT | Templates, variáveis, assinatura por canal, limite de caracteres, IA |
| [SOCIAL_CHANNELS.md](SOCIAL_CHANNELS.md) | BR-CHAN, BR-PUB | Conexões de canal e bots (CHAN); ciclo de vida, fila e dedupe de publicação (PUB) |
| [COUPONS.md](COUPONS.md) | BR-COUP | Cupons de loja divulgados pelo afiliado |
| [REFERRALS.md](REFERRALS.md) | BR-REF | Indicação e desconto na primeira compra |
| [SUBSCRIPTIONS_AND_PAYMENTS.md](SUBSCRIPTIONS_AND_PAYMENTS.md) | BR-PAY | Planos, cotas (`PlanAccessService`), checkout, webhooks |
| [ANALYTICS.md](ANALYTICS.md) | BR-ANLT | Cliques, métricas; separação clique × conversão × venda |
| [SECURITY_AND_COMPLIANCE.md](SECURITY_AND_COMPLIANCE.md) | BR-SEC | Regras fixas do produto, LGPD, termos, criptografia, HTTP |
| [ADMIN_OPERATIONS.md](ADMIN_OPERATIONS.md) | BR-ADM | Painel admin: métricas de clientes (a confirmar pelo dono) |
| [OFFER_MONITOR.md](OFFER_MONITOR.md) | BR-MON | Monitor de ofertas: leitura de grupos e páginas, fila, limites anti-banimento, LGPD |
| [CANVAS.md](CANVAS.md) | BR-CANV | Canvas de arte com IA: documento, upload, modelos, limite por plano, exportação PNG (planejada, épico #680) |

Cupons e indicação reaproveitam [../AFFILIATE_COUPONS.md](../AFFILIATE_COUPONS.md); API por chave está em
[../PUBLIC_API.md](../PUBLIC_API.md). Estes arquivos linkam em vez de copiar.

## Como os IDs funcionam

- Formato `BR-<DOMÍNIO>-NNN` (ex.: `BR-LINK-001`). O número é sequencial dentro do domínio e **nunca é reutilizado**:
  regra removida fica no catálogo com status explicando o motivo.
- Uma regra nova ganha o próximo número livre do domínio e entra no catálogo e no arquivo do domínio no mesmo PR.
- Specs (OpenSpec), issues e PRs citam o ID ("implementa BR-PAY-005").

## Status

| Status | Significado |
|---|---|
| implementada | O código faz o que a regra diz, com evidência `arquivo:linha` |
| parcial | Existe, mas com lacuna descrita (corrida, campo não validado, caminho que escapa) |
| ausente | Nem o código nem o schema fazem; pode estar documentada ou planejada |
| contraditória | Código, doc, spec ou teste dizem coisas diferentes; o arquivo do domínio mostra cada lado |

## Prioridade

| Prioridade | Quando |
|---|---|
| P0 | Dinheiro, segurança, dono dos dados, duplicidade de publicação ou promessa falsa ao cliente |
| P1 | Afeta o uso diário ou a confiança, sem perda direta |
| P2 | Qualidade ou consistência |
| P3 | Baixo impacto ou planejado para depois |

## Forma das regras

Regras críticas (autenticação, dono dos dados, pagamentos, desconto de indicação, cupons, deduplicação e
idempotência de publicação, segurança de webhook) usam a forma completa: domínio, tipo, status, prioridade,
descrição, objetivo de negócio, ator, pré-condições, validações obrigatórias, fluxo esperado, fluxos alternativos,
resultado esperado, restrições, impacto no banco, impacto na API, evidência e cenários de teste. As demais usam uma
linha de tabela.

**Tipo** separa a natureza da regra:

- **comercial:** decisão de negócio (preço, cota, o que cada plano tem, promessa ao cliente). Só o dono decide;
  valores que estão no código aparecem como "atuais", nunca como aprovados.
- **técnica:** decisão de engenharia (atomicidade, hash, timeout, escopo de consulta).

## Convenção de evidência

Caminhos relativos a `packages/backend/src/` (ex.: `campaigns/campaigns.service.ts:58` =
`packages/backend/src/modules/campaigns/campaigns.service.ts:58`; o prefixo `modules/` é omitido quando não há
ambiguidade). `prisma/...` = `packages/backend/prisma/...`; `test/...` = `packages/backend/test/...`; arquivos do frontend e da
raiz do repositório (ex.: `docker-compose.prod.yml`) aparecem pelo nome. "sem teste" quer
dizer que não achamos teste da regra; os testes citados existem, mas não foram executados neste levantamento.
Números de linha valem para `origin/develop` em 2026-11-06.

## Glossário de domínios

| Termo | Significado |
|---|---|
| Afiliado / usuário | Cliente do SIL que divulga produtos e ganha comissão da loja (não do SIL) |
| Marketplace / loja | Varejista ou rede de afiliados (Amazon, Shopee, Awin…) |
| Provider | Adaptador de uma loja que gera o link de afiliado pela integração oficial |
| ID de afiliado (tag) | Identificador do usuário no programa da loja (`MarketplaceTag`, cifrado) |
| Produto | Item do catálogo compartilhado, curado pelo ADMIN |
| Link de afiliado | URL gerada para o usuário (`AffiliateLink`), acessada pelo link curto `/r/:id` |
| Clique | Acesso não-bot ao link curto (`AffiliateLinkClick`) |
| Conversão / venda confirmada | Pedido informado pela API da rede; **o SIL ainda não tem esse dado** |
| Conexão de canal | Credencial de um canal (Telegram, Discord…) do usuário (`SocialConnection`) |
| Post / alvo | `SalesPost` (a mensagem) e `SalesPostTarget` (cada canal onde ela vai) |
| Campanha | Regra recorrente que escolhe oferta e gera posts para uma conexão |
| Modo de aprovação | `AUTOMATIC` (publica), `SEMI_AUTOMATIC` (gera rascunho), `MANUAL` (só dispara pelo botão) |
| Template | Texto com variáveis (`{nome}`, `{preco}`, `{link}`…) |
| Cupom | Cupom **da loja** divulgado pelo afiliado; não dá desconto no plano do SIL |
| Indicação | Código que dá ao indicado desconto na primeira compra de plano do SIL |
| Plano / assinatura | Tier (FREE, STARTER, PRO, BUSINESS, ENTERPRISE) e o vínculo do usuário com ele |
| `PlanAccessService` | Serviço único de limites de plano (`shared/plan-access/`) |

## Relação com o trabalho anterior

O branch `docs/sil-business-rules` (não mesclado) tem `docs/BUSINESS_RULES.md` (produto, dores, regras fixas) e
`docs/MVP_BACKLOG.md` (issues por versão). Esta pasta não repete o pitch nem o backlog; ela detalha as regras e
corrige afirmações daquele doc que o código não sustenta (tabela de canais, cota sem rascunho, aviso em todo post,
validação do webhook do Discord). Os números de issue citados (#NN) vêm desse backlog.
