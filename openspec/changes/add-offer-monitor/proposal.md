## Why

O usuário quer que o SIL **encontre ofertas sozinho e publique nos grupos dele**, sem montar cada post. Hoje o produto
publica posts criados pelo usuário ou por campanha, em agenda; não há monitor, nem leitura de grupo de origem, nem
varredura de página. O dono decidiu em 2026-11-18 que **monitorar grupos de WhatsApp e escanear páginas** entram no
produto, desde que com **limites que protejam o número do usuário de banimento** (pedido do dono).

Base já existente (lida no código, branch `feat/whatsapp-zapi-grupos`, PR #564):

- `modules/zapi/domain/send-policy.ts`: silêncio 22h–7h (Brasília), intervalo mínimo 90 s + jitter de 0 a 60 s,
  teto de 10 envios por hora por canal, aquecimento (10 envios por dia nos 3 primeiros dias do número), teto diário do
  plano (`Plan.maxZapiSendsPerDay`). Aplicado no **envio** (`ZapiSendService`), com guarda no Redis. O cliente não
  desliga nada disso.
- `egress-guard.ts` e `fetch-with-timeout.ts` (`shared/http/`): bloqueio de SSRF e timeout em chamada externa.
- O Omni Z-API **não** lista grupos nem lê metadados de grupo (`docs/ZAPI_WHATSAPP_GRUPOS.md`; `group-metadata` está
  "em desenvolvimento"). **Entrega** mensagens recebidas de grupo por webhook (`MESSAGE_RECEIVED`, com `group_id`,
  `group_name` e o telefone de quem escreveu), assinadas com HMAC-SHA256 (docs.omni, `webhooks/payloads` e
  `webhooks/signature`). Lido na documentação em 2026-11-18; **não testado ao vivo** (o canal do dono não tem webhook).
- **Não existe busca de ofertas em loja** nos providers: `MarketplaceProvider` só recebe uma URL
  (`validateProductUrl`, `generateAffiliateLink`). A fonte "busca em loja" fica **fora desta entrega**.

## What Changes

Capability nova `offer-monitor`: o usuário cria um **monitor** que busca ofertas, filtra e publica por conta própria,
dentro de limites fixos do servidor.

1. **Assistente de monitor** (tela e API): fonte → destino → lojas → filtros (desconto mínimo, lojas, palavras-chave no título como
   "perfume"; **categoria não**: `ProductData` dos providers não tem categoria) → horário e intervalo. Ao salvar, o monitor passa a rodar.
2. **Fontes**, cada uma com o próprio opt-in e limites; as duas entregam **URLs de produto**, que seguem o mesmo
   caminho (loja detectada, dados do produto, link de afiliado, post):
   - **Grupo de WhatsApp de origem** (Z-API/Omni): o monitor recebe as mensagens do grupo por webhook e extrai links.
   - **Scanner de página**: o usuário informa URLs de páginas de ofertas (qualquer URL pública) e o sistema as lê.
3. **Destino**: grupo de WhatsApp (Z-API), Telegram ou Discord, pelo fluxo normal de posts (`SalesPost` + fila), então
   quota, retry, deduplicação e logs são os existentes.
4. **Limites anti-banimento do monitor** (requisito central, detalhes no `design.md`): o monitor **nunca** publica mais
   rápido que a política de envio do canal; o intervalo escolhido é **travado** num piso derivado dessa política; o
   monitor respeita silêncio noturno, aquecimento e teto do plano; ofertas repetidas não saem de novo; excesso de
   ofertas vira **fila com descarte**, não rajada.
5. **Dashboard** do monitor: status, grupos ativos e limite do plano, ofertas encontradas/publicadas/descartadas e
   **por que** cada envio foi segurado (reusa `ThrottleReason`). Layout e textos nossos.

**Fora de escopo**: busca de ofertas direto na API de cada loja (não existe no código; change própria);
mostrar quantos membros tem o grupo (o Omni não expõe, ver "Decisões"); copiar textos, nomes, preços ou marca do concorrente; login em loja, burla de CAPTCHA ou de
bloqueio de bot; ler conversa privada (só o grupo informado, só links de oferta); responder ou enviar mensagem a
terceiros fora do grupo de destino; envio em massa; revender canal; definir preços dos planos.

**Relação com outras changes**:
- `add-zapi-whatsapp-groups` (PR #564): o monitor **depende** dela (canal, termo, política de envio). A spec e o código
  do monitor empilham nessa branch.
- `block-ssrf-in-channel-integrations`: o scanner usa o mesmo `egress-guard`, sem exceção.
- `docs/ZAPI_WHATSAPP_GRUPOS.md` ainda diz que ler/monitorar grupo "continua proibido": atualizar no mesmo PR.

## Decisões do dono (2026-11-18)

1. **Membros do grupo e "chegou ao limite"**: o dono quer ver quantas pessoas há nos grupos e se o limite foi
   atingido. O **limite** (uso do teto por hora e por dia) entra no dashboard. A **contagem de membros não é possível
   hoje**: o Omni não expõe metadados de grupo. Fica registrada como pendência; não inventamos o número.
2. **Scanner**: qualquer URL pública de **listagem**, protegida por `egress-guard`, `robots.txt` e limites por URL e
   por host. **Conceito oficial contra CAPTCHA** (pedido do dono): o scanner nunca baixa página de produto de loja; os
   dados vêm das APIs de afiliado dos providers, e ao primeiro bloqueio ou CAPTCHA ele para. Busca oficial de ofertas
   por loja (Shopee, AliExpress, Mercado Livre, Awin, Amazon Creators API) fica documentada como migração futura.
3. **Limite contra banimento e bloqueio de IP**: (a) o scanner nunca martela um site, para não bloquearem o IP do
   servidor; (b) quem **estoura os limites repetidamente** fica **bloqueado por um tempo** (trava do monitor do
   usuário, estado derivado no Redis), além do rate limit por IP que já é global. Interpretação do pedido "bloquear o ip".
4. **LGPD**: pode guardar só URL e hash. O dono pediu para pesquisar e aplicar segurança: ver "Segurança" no
   `design.md`. Fontes: guia de legítimo interesse da ANPD (2024) e alerta da ANPD sobre raspagem; **ainda precisa de
   revisão de advogado** junto com a seção 13 de `/terms`.

## Perguntas abertas

1. **Teto de monitores e de grupos por plano** (`Plan.maxMonitors`, `Plan.maxMonitorSources`): valores comerciais, do
   dono. A migration entra com 0 (nada liberado).
2. **Teto de leitura** do grupo: o monitor de grupo consome o teto diário de envio do plano ou há teto de leitura à
   parte? Proposta: só limite de ingestão por minuto (`MONITOR_INGEST_PER_MINUTE`), sem contar no teto de envio.
3. **Webhook por usuário**: o webhook do Omni é criado no canal do próprio usuário (Secret Key dele). Quem registra,
   o usuário no painel do Omni ou o SIL pela API? Proposta: o SIL registra, com consentimento, e mostra o estado.
