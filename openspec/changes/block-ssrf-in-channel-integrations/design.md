## Context

Hoje cada publisher chama `fetch` direto. O Node 22 segue redirecionamentos por padrão, resolve DNS por conta própria e
não limita tempo nem tamanho. Para Discord, Postiz e Weibo o destino vem do usuário. A change
`add-specs-for-untested-modules` resolve o caso do `testDiscord` com uma lista de hosts no próprio service; isso não
cobre Postiz (self-hosted não tem host conhecido), nem a imagem do Weibo, nem os redirecionamentos.

## Decisions

- **Um único cliente de saída (`OutboundHttpService`) em `shared/http`, sem dependência nova.** Usa `node:https`
  (não `fetch`), porque só assim é possível validar o endereço **no momento da conexão**: a opção `lookup` do
  `https.request` recebe o IP que vai ser usado e a política o recusa antes do `connect`. Checar o DNS antes e chamar
  `fetch` depois deixaria uma janela de DNS rebinding (o nome resolve para IP público na checagem e para `127.0.0.1` na
  conexão). `undici` (que permitiria `Agent` com `connect.lookup`) não é dependência do pacote, e adicioná-la só para
  isso não se justifica. Cuidado de implementação: com `autoSelectFamily` do Node 20+, o `lookup` pode ser chamado com
  `all: true` e deve devolver a lista de endereços; todos precisam passar na política, e o erro deve ser uma classe
  própria (`EgressBlockedError`).
- **Redirecionamento nunca é seguido.** `https.request` não segue redirecionamentos; uma resposta 3xx vira falha
  `Destino não permitido para este canal`. Equivale ao `redirect: 'manual'` que o `fetch` ofereceria, sem o risco de
  alguém reativar o padrão. Redirecionamento legítimo para um webhook de canal não é esperado nas APIs oficiais usadas.
- **Política por canal, não global.** Cada publisher passa `{ allowedHosts }`. Hosts fixos: `api.telegram.org`,
  `api.twitter.com`, `graph.facebook.com` (Instagram e WhatsApp), `api.line.me`, `api.notion.com`, `api.vk.com`,
  `api.weixin.qq.com`, `api.weibo.com`. Discord: `discord.com` e `discordapp.com` (e subdomínios, comparados por rótulo
  inteiro: `discord.com.evil.example` e `evildiscord.com` não passam) com caminho `/api/webhooks/`. Mesmo para os hosts
  fixos, a verificação por IP continua valendo (defesa em profundidade contra DNS envenenado).
- **Postiz self-hosted é o caso sem lista possível.** O usuário aponta para a instância dele. Regra: `api.postiz.com`
  ou qualquer host `https` cuja resolução caia só em IP público, com a mesma checagem na conexão. Alternativa
  rejeitada: exigir lista por variável de ambiente (`POSTIZ_ALLOWED_HOSTS`), que quebraria o recurso para todo
  self-hosted novo e empurraria um deploy a cada cliente. Risco residual registrado abaixo.
- **Bloqueio de IP com `node:net.BlockList`.** Faixas IPv4: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`,
  `169.254.0.0/16` (inclui `169.254.169.254`), `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `198.18.0.0/15`,
  `224.0.0.0/4`, `240.0.0.0/4`. Faixas IPv6: `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, `64:ff9b::/96`, e
  endereços IPv4 mapeados (`::ffff:a.b.c.d`) que devem ser reavaliados como IPv4. Sem lista de nomes de host
  (`localhost`, `metadata.google.internal`): o nome cai na checagem por IP depois de resolvido.
- **URL com credenciais embutidas é recusada.** `https://discord.com@10.0.0.1/...` tem `hostname` interno e `username`
  `discord.com`; a política olha `URL.hostname` e rejeita qualquer URL com `username` ou `password`.
- **Limites.** Tempo total de 10 s (abortando a requisição), corpo de resposta de no máximo 1 MiB para APIs e 5 MiB
  para a imagem do Weibo (parâmetro), com leitura em fluxo e abortando ao estourar; sem isso, uma URL interna que
  devolve um arquivo gigante esgota memória do worker.
- **Erro de publicação sem corpo de terceiros.** O cliente devolve `{ status, ok, body }` só para o publisher, que
  decide o resultado. O `errorMessage` que sobe é montado de uma lista fixa por categoria. O detalhe (status, nome do
  host, código do erro) vai ao `Logger` sem token, sem URL de credencial e sem corpo. Alternativa rejeitada: truncar ou
  filtrar o corpo do provedor, que continua sendo um canal de exfiltração (qualquer texto serve ao atacante).
- **Validação no cadastro além da checagem na conexão.** `automation/social-connections.service.ts` valida a
  credencial por plataforma ao criar e ao atualizar, e recusa com 400. Na atualização, a plataforma vem de uma
  leitura escopada (`findFirst({ id, userId })`) e a escrita continua por `updateOwned`. A checagem na hora de
  publicar continua obrigatória: o DNS pode mudar depois do cadastro.
- **Guard de plano reutilizado, não duplicado.** `automation/guards/plan-feature.guard.ts` (usa
  `PlanAccessService.hasApiAccess`) é aplicado às rotas de `social-connections`. Se a change
  `enforce-module-boundaries` classificar o import `social-connections -> automation/guards` como proibido, mover o
  guard para `shared/plan-access/` e reexportar, em vez de copiar.

## Risks / Trade-offs

- [Postiz self-hosted ainda aceita qualquer host público] -> o usuário só consegue fazer o servidor chamar hosts
  públicos, nunca internos, e a resposta não volta ao cliente; o abuso restante é o de um relé de POST autenticado, com
  cota do plano.
- [Mensagens de erro menos úteis] -> o usuário perde a descrição do provedor (ex.: "chat not found"). Mitigação: a
  mensagem fixa traz o status HTTP, e o detalhe fica no log; se o produto quiser mensagens ricas, deve ser uma lista
  fechada de códigos conhecidos, em change própria.
- [`node:https` em vez de `fetch` muda o formato da resposta] -> o cliente expõe uma interface pequena (`status`, `ok`,
  `json()`, `text()`, `buffer()`); os publishers são adaptados um a um e os specs existentes passam a mockar o cliente.
- [Um IP público de hospedagem compartilhada pode abrigar serviço sensível] -> fora do alcance desta change; vale
  para qualquer cliente de saída.
- [Ordem com `add-specs-for-untested-modules`] -> se esta change for aplicada antes, o `testDiscord` fica com a lista
  de hosts local por um tempo; nenhum conflito de código, mas as duas listas devem ser reconciliadas na tarefa 3.3.
