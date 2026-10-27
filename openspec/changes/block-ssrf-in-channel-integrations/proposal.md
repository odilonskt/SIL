## Why

O backend faz requisições HTTP de saída para destinos que o usuário controla, sem nenhuma barreira, e devolve ao
usuário o corpo da resposta. É SSRF com leitura (ALTA): qualquer conta com plano de automação alcança serviços
internos (APIs e painéis na rede do container, endpoint de metadata da nuvem) e lê o resultado. Verificado em
`packages/backend/src/modules/`:

- **Credencial livre.** `automation/social-connections.service.ts:36` cifra `dto.credential` sem olhar o conteúdo, e
  `automation/dto/create-social-connection.dto.ts` só exige `@IsString() @IsNotEmpty()`. Nada valida host, esquema ou
  formato por plataforma.
- **Discord.** `automation/publishers/discord.publisher.ts:16,32` faz `fetch(webhookUrl)` com a URL da credencial, e
  `:42-46` devolve `Discord respondeu <status>: <corpo da resposta>`; no `catch` (`:51-54`) devolve `error.message`.
- **Postiz.** `automation/publishers/postiz.publisher.ts:45-47` usa `cred.baseUrl` como base do `fetch`, e `:73-80`
  devolve `body.message`/`body.error` da resposta.
- **Weibo.** `automation/publishers/weibo.publisher.ts:33-38` faz `fetch(payload.imageUrl)` e anexa o conteúdo ao post
  (`form.set('pic', ...)`). `imageUrl` vem de `automation/dto/create-sales-post.dto.ts:8-10`, `@IsString()` livre. O
  atacante busca uma URL interna e recebe o conteúdo como imagem do próprio post no Weibo dele.
- **A resposta chega ao cliente.** `sales-posts.service.ts:316-322` (`dispatch`) grava `result.errorMessage` em
  `SalesPostTarget.errorMessage`, e `POST_SUMMARY_SELECT` (`:11-25`, campo na linha 21) o devolve em
  `GET /automation/posts` e `GET /automation/posts/:id` (`findAll`/`findOne`, linhas 97 e 122). O mesmo vale para a
  execução de campanha: `campaigns/campaigns.service.ts:254-275` grava o `errorMessage` do publisher no alvo.
  Os demais publishers (Telegram, X, Instagram, LINE, Notion, VK, WeChat, WhatsApp, Weibo) também devolvem
  `body.description`/`body.message`/`error.message` de terceiros.
- **Sem plano exigido.** `social-connections/social-connections.controller.ts:30-35` (`POST /social-connections`) e as
  outras rotas do controller não têm `PlanFeatureGuard`, enquanto o controller equivalente
  `automation/social-connections.controller.ts` tem. Qualquer conta, até a gratuita, cadastra um destino.

Cenário de ataque: o usuário cria uma conexão DISCORD com `webhookUrl` apontando para um serviço interno, publica um
post e lê o corpo da resposta de erro em `errorMessage` via `GET /automation/posts/:id`. Com Postiz, o `baseUrl`
aponta para o serviço interno e a mensagem de erro volta do mesmo jeito. Com Weibo, a imagem do post vira o conteúdo
da URL interna.

**Correções de fato frente ao briefing**: `postiz.publisher.ts` tem 89 linhas; o `baseUrl` está em `:45-47`, não em
`:102-104`. O trecho de campanha é `campaigns.service.ts:254-275` (as linhas 238-246 são o ramo semiautomático, que não
publica). `POST_SUMMARY_SELECT` está em `:11-25`, não em `:14-18`. Também não há nada "já tratado" em `automation/`:
a change `add-specs-for-untested-modules` cobre só `modules/social-connections/social-connections.service.ts`
(`testDiscord`).

**Relação com `add-specs-for-untested-modules` (vem primeiro).** Ela já fecha, em `modules/social-connections`:
`webhookUrl` do Discord só em `https` e `discord.com`/`discordapp.com` com caminho `/api/webhooks/`, mensagens fixas em
`testConnection`, e a não devolução de `credential`. Esta change **não repete** esses requisitos: ela cobre o que
ficou de fora (os publishers e a credencial de `modules/automation`, o Postiz, o Weibo, o `errorMessage` persistido e
o guard de plano), e **generaliza** a lista de hosts da outra para um cliente de saída único. Ordem: aplicar a tarefa
2.2 de `add-specs-for-untested-modules` antes; depois, na tarefa 3.3 daqui, o `testDiscord` passa a usar o cliente
compartilhado com a mesma política (os cenários dela continuam valendo).

## What Changes

- Um **cliente HTTP de saída único** (`shared/http`) usado por todos os publishers e pelo teste de conexão, com: lista
  de hosts permitidos por canal, somente `https`, recusa de URL com credenciais embutidas, bloqueio de IP privado,
  loopback, link-local, metadata e demais faixas reservadas **checado sobre o endereço realmente conectado** (depois
  da resolução de DNS, sem janela para DNS rebinding), nenhum redirecionamento seguido, tempo limite e tamanho máximo
  de resposta.
- Os publishers de host fixo (Telegram, X, Instagram, LINE, Notion, VK, WeChat, WhatsApp, Weibo) passam a declarar o
  host da API oficial e a usar o cliente; Discord só aceita `discord.com`/`discordapp.com`; Postiz aceita
  `api.postiz.com` ou um host `https` público informado pelo usuário (self-hosted), validado por IP.
- O Weibo só busca `imageUrl` por `https` público, com tipo `image/*` e limite de tamanho.
- A credencial de cada canal é **validada no cadastro** (JSON, campos exigidos, destino permitido), e `imageUrl` do
  post passa a exigir URL `https`.
- **Nada de corpo de resposta de terceiros ao cliente**: o `errorMessage` persistido e devolvido passa a ser uma
  mensagem fixa por categoria (recusado com status, destino bloqueado, tempo esgotado, falha de rede); o detalhe vai
  para o log do servidor, sem token nem URL de credencial.
- `PlanFeatureGuard` nas rotas de `social-connections`.
- Fora de escopo: unificar `modules/social-connections` com `modules/automation/social-connections` (decisão de
  arquitetura já adiada pela outra change); sanear linhas antigas de `SalesPostTarget.errorMessage` (pertencem ao
  próprio autor, que já as via); limitar o tamanho de `message`; `fetch` dos marketplaces e do Mercado Pago, que usam
  hosts fixos de código e não destino do usuário.

## Capabilities

### New Capabilities
- `outbound-http-egress`: toda requisição de saída feita a pedido de um usuário passa por um cliente que restringe
  host, esquema, IP final, redirecionamento, tempo e tamanho.
- `channel-publishing-safety`: validação da credencial de canal no cadastro, mensagens de erro de publicação sem corpo
  de terceiros e plano exigido para gerenciar conexões.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de saída HTTP; `owned-resource-writes` e `sales-post-lifecycle` não mudam -->

## Impact

- Novo `packages/backend/src/modules/shared/http/` (`outbound-http.service.ts`, `egress-policy.ts`, módulo e specs).
- `packages/backend/src/modules/automation/publishers/*.ts` (11 dos 13 arquivos fazem `fetch` e são adaptados; `saas-feed` e `tiktok-shop` não fazem requisição), `automation.module.ts`.
- `packages/backend/src/modules/automation/social-connections.service.ts` e `dto/create-sales-post.dto.ts`.
- `packages/backend/src/modules/social-connections/social-connections.controller.ts` e `.module.ts` (guard de plano);
  `social-connections.service.ts` só na tarefa 3.3 (depende da outra change).
- `packages/backend/src/modules/automation/sales-posts.service.ts` e `campaigns/campaigns.service.ts` (nenhuma mudança
  de lógica esperada: o `errorMessage` já nasce seguro no publisher; só ganham teste).
- Sem migration, sem variável de ambiente nova, sem dependência nova (usa `node:https`, `node:dns` e `node:net`).
- Efeito visível ao usuário: a mensagem de falha de publicação deixa de trazer o texto do provedor (por exemplo, a
  descrição do Telegram); fica "O canal recusou a publicação (HTTP 400)". O detalhe segue no log do servidor.
