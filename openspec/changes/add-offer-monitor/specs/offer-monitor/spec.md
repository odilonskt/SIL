## ADDED Requirements

### Requirement: Intervalo do monitor respeita o piso anti-banimento
O sistema SHALL recusar com 400 um intervalo menor que `max(ZAPI_MIN_GAP_SECONDS + ZAPI_GAP_JITTER_SECONDS,
ceil(3600 / ZAPI_HOURLY_CAP))` quando o destino é WhatsApp (Z-API), e SHALL devolver esse piso em `GET /monitors/limits`.
O piso SHALL ser calculado no servidor a partir da política de envio, nunca no cliente nem fixo no código.

#### Scenario: 5 minutos é recusado com os padrões
- **GIVEN** `ZAPI_HOURLY_CAP=10` e o destino é um grupo de WhatsApp
- **WHEN** o usuário salva um monitor com intervalo de 300 s
- **THEN** a resposta é 400 e a mensagem informa o piso de 360 s

#### Scenario: piso acompanha o ambiente
- **GIVEN** `ZAPI_HOURLY_CAP=6`
- **WHEN** o usuário consulta `GET /monitors/limits`
- **THEN** o piso devolvido é 600 s

### Requirement: Monitor nunca publica acima da política de envio do canal
O sistema SHALL publicar pelo `ZapiSendService` e SHALL NOT contornar silêncio noturno, intervalo, teto por hora,
aquecimento nem teto diário do plano. Envio segurado SHALL ser adiado (motivo reiniciável) ou descartado com o
`ThrottleReason`, nunca reenviado em rajada.

#### Scenario: janela do usuário cortada pelo silêncio
- **GIVEN** um monitor com janela de 08h às 23h
- **WHEN** chega 22h30 (Brasília)
- **THEN** nada é publicado e a oferta fica na fila até 7h ou vence

#### Scenario: teto diário do plano
- **GIVEN** um usuário que já usou o teto diário do plano
- **WHEN** o monitor encontra uma oferta nova
- **THEN** a oferta é descartada com `PLAN_DAILY_LIMIT` e nenhum envio é feito

#### Scenario: número novo em aquecimento
- **GIVEN** um número com menos de 3 dias de uso
- **WHEN** o monitor já enviou 10 ofertas no dia
- **THEN** a próxima é segurada com `WARMUP_DAILY_LIMIT`

#### Scenario: guarda indisponível
- **GIVEN** o Redis da guarda fora do ar
- **WHEN** o monitor tenta publicar
- **THEN** o envio é adiado com `GUARD_UNAVAILABLE` e nada é enviado sem a guarda

### Requirement: Cadência, fila e deduplicação
O monitor SHALL publicar no máximo 1 oferta por tick, SHALL manter fila limitada com validade, descartando a mais
antiga ao encher ou vencer, e SHALL NOT repetir a mesma oferta no mesmo destino dentro de `MONITOR_DEDUPE_HOURS`.

#### Scenario: muitas ofertas de uma vez
- **GIVEN** 50 ofertas encontradas no mesmo tick
- **WHEN** o monitor processa
- **THEN** 1 é publicada (respeitada a política), até `MONITOR_QUEUE_MAX` ficam na fila e o resto é descartado

#### Scenario: oferta vencida
- **GIVEN** uma oferta na fila há mais de `MONITOR_OFFER_TTL_MINUTES`
- **WHEN** chega a vez dela
- **THEN** é descartada com `EXPIRED` e não é publicada

#### Scenario: oferta repetida
- **GIVEN** uma oferta já na fila ou publicada no destino há menos de `MONITOR_DEDUPE_HOURS`
- **WHEN** o monitor a encontra de novo (mesmo com outros parâmetros de rastreio)
- **THEN** é ignorada na entrada e nenhuma linha nova é gravada

### Requirement: Disjuntor pausa o monitor em falhas seguidas
O sistema SHALL pausar o monitor com `PAUSED_BY_GUARD` após 3 falhas seguidas de envio e SHALL NOT retomá-lo sozinho.

#### Scenario: instância caiu
- **GIVEN** 3 envios seguidos falham
- **WHEN** o 3º falha
- **THEN** o monitor passa a `PAUSED_BY_GUARD`, o usuário é avisado e nenhuma tentativa nova ocorre até ele retomar

### Requirement: Limites de plano e escopo do usuário
O sistema SHALL aplicar `Plan.maxMonitors` e `Plan.maxMonitorSources` pelo `PlanAccessService` e SHALL escopar todo
acesso por `where: { userId }` do token. Valor 0 SHALL significar "não incluído". Monitor, origem e destino de outro
usuário SHALL resultar em 404.

#### Scenario: plano sem monitor
- **GIVEN** um plano com `maxMonitors=0`
- **WHEN** o usuário cria um monitor
- **THEN** a resposta é 403

#### Scenario: acima do limite
- **GIVEN** um usuário com o número máximo de monitores
- **WHEN** cria mais um
- **THEN** a resposta é 403 e nada é criado

#### Scenario: destino de outro usuário
- **GIVEN** uma conexão de destino que pertence ao usuário A
- **WHEN** o usuário B a usa em um monitor
- **THEN** a resposta é 404

### Requirement: Leitura passiva do grupo de origem, sem guardar mensagem de terceiros
O monitor SHALL ler apenas grupos informados pelo usuário, pelo canal dele, de forma passiva (sem enviar, responder,
reagir nem entrar em grupo). SHALL guardar somente a URL da oferta e o hash da mensagem, e SHALL NOT guardar texto,
autor nem número. SHALL recusar destino igual à origem. Exige termo de risco aceito.

#### Scenario: nada de terceiros no banco
- **GIVEN** uma mensagem de grupo com texto, nome e número do autor
- **WHEN** o monitor a processa
- **THEN** só a URL e o hash são gravados; texto, nome e número não aparecem em tabela nem em log

#### Scenario: origem igual ao destino
- **GIVEN** um grupo escolhido como origem e destino
- **WHEN** o usuário salva
- **THEN** a resposta é 400

#### Scenario: sem termo de risco
- **GIVEN** um usuário que não aceitou o termo
- **WHEN** ativa fonte de grupo de WhatsApp
- **THEN** a resposta é 403

#### Scenario: excesso de mensagens
- **GIVEN** mais mensagens por minuto que `MONITOR_INGEST_PER_MINUTE`
- **WHEN** o monitor processa
- **THEN** o excesso é ignorado e o monitor continua saudável

### Requirement: Scanner lê só listagens e nunca contorna bloqueio
O scanner SHALL ler apenas a página de listagem informada pelo usuário (HTML, RSS, Atom ou sitemap) e SHALL NOT
baixar página de produto de loja: título e preços vêm do provider oficial. SHALL passar pelo `egress-guard`, usar
`fetchWithTimeout` e limite de tamanho, respeitar `robots.txt` e `Retry-After`, e o intervalo mínimo por URL e por
host. SHALL NOT executar JavaScript nem usar login, cookie de usuário, CAPTCHA solver ou rotação de IP. Ao primeiro
sinal de bloqueio (403, 429, 503 com `Retry-After` ou desafio de CAPTCHA) SHALL parar a URL com `BLOCKED_BY_SITE`,
avisar o usuário e não tentar de novo sozinho.

#### Scenario: página de produto da loja não é baixada
- **GIVEN** uma listagem com links de produto da Shopee e da Amazon
- **WHEN** o scanner processa
- **THEN** só a listagem é requisitada; os dados do produto vêm do provider oficial

#### Scenario: URL interna
- **GIVEN** uma URL que resolve para IP interno ou metadados de nuvem
- **WHEN** o usuário a cadastra ou o scanner a segue por redirect
- **THEN** a requisição é bloqueada e nada é buscado

#### Scenario: robots.txt proíbe
- **GIVEN** um `robots.txt` que proíbe o caminho
- **WHEN** o scanner roda
- **THEN** a URL não é lida e fica `BLOCKED_BY_SITE`

#### Scenario: site responde 403, 429 ou CAPTCHA
- **GIVEN** a página devolve 403, 429 ou desafio de CAPTCHA
- **WHEN** o scanner lê
- **THEN** a URL é pausada, o usuário é avisado e não há nova tentativa até ele retomar

#### Scenario: intervalo por host
- **GIVEN** duas URLs do mesmo host
- **WHEN** o scanner roda
- **THEN** as leituras ficam separadas por pelo menos `SCAN_HOST_MIN_GAP_SECONDS`

### Requirement: Dados e link de afiliado só por caminho oficial
O monitor SHALL publicar apenas ofertas cuja loja tem provider registrado, cujos dados vieram da API oficial do
provider e cujo link de afiliado foi gerado pelo caminho oficial existente. Oferta de loja sem provider SHALL ser
descartada com `UNSUPPORTED_STORE`; sem dado oficial do produto, com `PRODUCT_UNAVAILABLE`.

#### Scenario: loja sem provider
- **GIVEN** uma URL de loja que não tem provider
- **WHEN** o monitor a encontra
- **THEN** é descartada com `UNSUPPORTED_STORE` e não é publicada

### Requirement: Dashboard explica por que um envio foi segurado
O sistema SHALL expor por monitor o estado, o uso do limite do plano, as contagens de encontradas, publicadas e
descartadas e o motivo de cada descarte ou adiamento.

#### Scenario: motivo visível
- **GIVEN** uma oferta segurada por `HOURLY_LIMIT`
- **WHEN** o usuário abre o dashboard do monitor
- **THEN** vê a oferta com o motivo "limite por hora", sem erro técnico cru

### Requirement: Webhook do Omni autenticado, deduplicado e sem dado de terceiros
O sistema SHALL aceitar `MESSAGE_RECEIVED` só com `x-webhook-signature` válida (HMAC-SHA256 sobre
`{t}\n{topic}\n{partition}\n{offset}\n{corpo}`, comparação em tempo constante e `t` dentro da tolerância). SHALL
responder 2xx rápido, deduplicar por 24 h pela chave de idempotência assinada, por endpoint, e descartar, antes de gravar qualquer coisa,
mensagem que não seja de um grupo-fonte cadastrado.

#### Scenario: assinatura inválida
- **GIVEN** um webhook com assinatura errada, ausente ou fora da tolerância de relógio
- **WHEN** chega em `POST /monitors/webhooks/omni`
- **THEN** a resposta é 401, nada é gravado e o corpo não é ecoado

#### Scenario: entrega repetida
- **GIVEN** uma entrega já processada (mesma chave de idempotência assinada)
- **WHEN** o Omni reenvia
- **THEN** a resposta é 2xx e a oferta não é duplicada

#### Scenario: mensagem de grupo que não é fonte
- **GIVEN** uma mensagem de um grupo que nenhum monitor usa, ou uma conversa individual
- **WHEN** o webhook chega
- **THEN** é descartada sem gravar URL, hash, texto, nome nem telefone

### Requirement: Bloqueio temporário por abuso dos limites
O sistema SHALL contar violações de limite por usuário e, ao atingir `MONITOR_ABUSE_STRIKES` na janela, SHALL bloquear o
usuário por `MONITOR_LOCKOUT_MINUTES`, respondendo 429 e pulando os ciclos, com `AuditLog`. O bloqueio é derivado (validade no Redis), sem estado no banco.

#### Scenario: tentativas repetidas abaixo do piso
- **GIVEN** um usuário que tentou salvar intervalo abaixo do piso `MONITOR_ABUSE_STRIKES` vezes na janela
- **WHEN** tenta de novo
- **THEN** a resposta é 429, os ciclos dos monitores dele são pulados e existe `AuditLog` `MONITOR_LOCKED_OUT`

#### Scenario: liberação automática
- **GIVEN** um usuário bloqueado cujo prazo acabou
- **WHEN** ele usa a API
- **THEN** o acesso volta e os monitores continuam no estado em que estavam
