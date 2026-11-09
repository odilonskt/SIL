## Context

O backend usa o `fetch` nativo do Node 22 em todo lugar; nenhuma chamada tem limite de tempo. O caso que dispara a
issue é o worker BullMQ de publicação (`automation/queue/sales-post-dispatch.processor.ts`): se um canal aceita a
conexão e nunca responde, o job trava até o timeout da fila (nenhum configurado hoje; o padrão do BullMQ não aborta a
promise do processor) e o retry do BullMQ publica de novo nos canais que já tinham recebido.

Duas outras changes do backlog tocam nos mesmos arquivos por motivos diferentes; nenhuma está arquivada/aplicada
ainda (conferido em `openspec/changes/`, nenhuma delas tem `openspec archive` rodado):

- **`make-sales-post-dispatch-retry-safe`** (em implementação agora, branch `fix/automation-dispatch-reliability`,
  worktree separado): isolamento por alvo no `dispatch`, retry só do que é transitório, publishers que nunca lançam.
  A infraestrutura dela (`safeFetch`, `networkFailure`/`httpFailure` com `retryable`, contrato
  `describePublisherContract`) **já está presente neste worktree** — ou seja, já foi aplicada em `develop` antes
  deste worktree ser criado, e o outro agente trabalha em cima dela. Esta é a razão de a contagem de call sites ter
  caído de 35 para 20: os 11 publishers com I/O já roteiam por um único `safeFetch`.
- **`block-ssrf-in-channel-integrations`** (proposta, ainda não implementada): planeja um `OutboundHttpService` em
  `shared/http/` baseado em `node:https` (não `fetch`) para os publishers e o teste de conexão de
  `social-connections`, com política de host/IP permitido, sem redirecionamento, e **também** um timeout (fixo em
  10s no desenho dela). Ela cobre só destino controlado pelo usuário e explicitamente deixa de fora "`fetch` dos
  marketplaces e do Mercado Pago, que usam hosts fixos de código e não destino do usuário" — ou seja, não cobre 9 dos
  14 arquivos desta change (marketplace, Mercado Pago, TikTok Shop, clients de bot do Telegram/Discord, teste de
  conexão genérico).

## Decisions

- **Um único helper (`fetchWithTimeout`) em cima do `fetch` nativo, não um cliente HTTP novo.** Diferente do
  `OutboundHttpService` de `block-ssrf-in-channel-integrations` (que precisa de `node:https` para validar o IP no
  momento da conexão), esta change não tem requisito de segurança — só precisa abortar uma chamada lenta. `fetch` +
  `AbortSignal.timeout` resolve isso com zero dependência nova e zero reescrita de corpo/headers/resposta nos 20 call
  sites. Alternativa rejeitada: usar a mesma abstração da change de SSRF — exigiria esperar ela ser implementada
  (ainda é só proposta) e cobriria só 5 dos 14 arquivos (os publishers), deixando os outros 9 sem timeout.
- **Valor do timeout configurado uma vez no bootstrap, não lido por `fetch-with-timeout.ts` via `process.env`.** A
  regra do `CLAUDE.md` raiz é "env vars são declaradas em `env.schema.ts` antes do uso; nenhum `process.env.X` cru".
  `fetch-with-timeout.ts` é um módulo de funções livres (mesmo padrão de `shared/http/is-bot-user-agent.ts`), sem
  injeção de dependência, então não pode receber `ConfigService` nos ~20 call sites sem aumentar a mudança em cada
  arquivo (contrário ao pedido de troca mínima de call site). A solução usa o mesmo padrão que `main.ts` já aplica
  para `TRUST_PROXY_HOPS`/`applyTrustProxy`: o bootstrap lê `configService.get<number>('HTTP_FETCH_TIMEOUT_MS')` (já
  validado e com o padrão do Zod aplicado) e chama `configureFetchTimeout(ms)`, que guarda o valor num módulo-nível
  dentro de `fetch-with-timeout.ts`. `fetchWithTimeout` usa esse valor como padrão do parâmetro opcional `timeoutMs`
  quando o chamador não passa um; se `configureFetchTimeout` nunca for chamado (ex. um teste unitário que instancia o
  provider direto, sem subir o `AppModule`), cai num `DEFAULT_FETCH_TIMEOUT_MS = 15_000` constante, igual ao padrão do
  schema, para o comportamento ser o mesmo com ou sem bootstrap completo.
  - Alternativa rejeitada: cada call site chama `this.config.get('HTTP_FETCH_TIMEOUT_MS')` e passa como terceiro
    argumento. Mais explícito, mas obriga injetar `ConfigService` em arquivos que hoje não o têm (ex.
    `social-connections.service.ts`) e tira o "trocar só `fetch(` por `fetchWithTimeout(`" pedido para minimizar o
    diff e o conflito de merge com a outra change em andamento.
- **Assinatura:** `fetchWithTimeout(input: string | URL, init?: RequestInit, timeoutMs?: number): Promise<Response>`.
  Quando `init?.signal` existe, o sinal interno de timeout é combinado com `AbortSignal.any([init.signal,
  AbortSignal.timeout(timeoutMs)])`; quando não existe, `init.signal` recebe só `AbortSignal.timeout(timeoutMs)`.
  Nenhum call site desta change passa `init.signal` hoje (conferido: não há `AbortController`/`AbortSignal` em
  `src`), então a combinação é comportamento preparado para o futuro, não exercido pelos 20 call sites atuais — mas
  testado isoladamente no spec do helper.
- **Publishers não precisam de nenhuma mudança de lógica.** `safeFetch` (`publisher-errors.ts:39-46`) já é
  `try { return await fetch(...) } catch { return null }`; trocando `fetch` por `fetchWithTimeout` ali, um abort por
  timeout cai no mesmo `catch` de qualquer erro de rede e os publishers continuam devolvendo `null`, que cada um já
  trata como `networkFailure(label)` → `{ success: false, errorMessage, retryable: true }`. Isso cobre literalmente o
  critério de aceite "timeout em um publisher vira `{success:false, errorMessage}`" sem tocar em nenhum
  `*.publisher.ts`.
- **As 9 chamadas fora de `safeFetch` não ganham tratamento de erro novo.** `tiktok-shop.service.ts` é chamado direto
  de `tiktok-shop.controller.ts` (requisição HTTP, não job BullMQ): uma exceção de abort vira uma resposta de erro do
  Nest, não um worker travado. `social-connections.service.ts` já embrulha `testTelegram`/`testDiscord` num
  `try/catch` externo (`testConnection`, linha ~162) que devolve `{success:false, error}` em qualquer exceção — o
  timeout só limita quanto tempo isso leva. Os demais (marketplace, Mercado Pago, clients de bot) não rodam dentro de
  um processor BullMQ hoje; revisar o tratamento de erro deles é outra issue, não esta.
- **`HTTP_FETCH_TIMEOUT_MS` padrão 15000 (15 s).** Alto o bastante para a latência típica de API de marketplace/
  pagamento, baixo o bastante para não estourar o `lockDuration` padrão do BullMQ (30 s) nem mesmo com duas chamadas
  sequenciais lentas. Risco residual: um post com vários alvos que dão timeout em sequência ainda pode se aproximar
  do `lockDuration`; ajustar o `lockDuration` da fila (se necessário) é decisão da change de retry, não desta.
  Limites do schema (1000–60000 ms) seguem o mesmo padrão de `TRUST_PROXY_HOPS`/`CLICK_DEDUP_SECONDS`
  (`z.coerce.number().int().min().max().default()`), rejeitando configuração sem sentido (timeout de 1 ms ou de mais
  de 1 min) na subida do processo.

## Coordenação (não é conflito de código, é ordem/sobreposição)

- **`make-sales-post-dispatch-retry-safe`**: só compartilhamos uma linha (`publisher-errors.ts:42`, dentro de
  `safeFetch`). Essa change mexe em `dispatch`/`runOnce`/`*.publisher.ts` (lógica de retry), não na implementação de
  `safeFetch` em si. Se ela também tocar essa mesma linha por acaso, resolver por rebase simples — não há lógica
  concorrente, só o nome da função chamada.
- **`block-ssrf-in-channel-integrations`** (ainda não implementada): se ela for aplicada depois desta, o caminho dos
  publishers passa a usar `OutboundHttpService` (que já embute seu próprio timeout de 10 s) em vez de `safeFetch`/
  `fetchWithTimeout` — o timeout desta change nesse trecho fica redundante, não quebrado; o `fetchWithTimeout`
  continua sendo o único timeout dos 9 arquivos fora do escopo dela. Se ela for aplicada antes desta, a tarefa 2.1
  desta change não encontra mais `fetch(` em `publisher-errors.ts` (o publisher já usa `OutboundHttpService`); nesse
  caso a tarefa 2.1 é descartada na aplicação (sem impacto nas outras 19 chamadas).

## Risks / Trade-offs

- [`lockDuration` padrão do BullMQ (30s) e múltiplos alvos lentos em série] -> um post com 3+ canais que deem timeout
  em sequência (15s cada) pode se aproximar do limite de stall; mitigação fora de escopo (tuning de fila é da change
  de retry).
- [Sem padrão `undici`/`Agent` reaproveitável entre chamadas] -> cada `fetchWithTimeout` cria um
  `AbortSignal.timeout` novo; custo desprezível (não é um recurso de rede, é um timer).
- [`configureFetchTimeout` é estado de módulo, não DI] -> aceitável pelo mesmo padrão já usado por
  `applyTrustProxy`/`trust proxy` do Express; documentado para não surpreender quem procurar por injeção de
  `ConfigService` no helper.
