# WhatsApp em grupos por QR Code (Baileys)

Recurso **opcional e não oficial**: o cliente divulga produtos de afiliado em grupos de WhatsApp pelo número dele, lido
por **QR Code**. A conexão usa a biblioteca **Baileys** (WhatsApp Web, não oficial) rodando **no backend**: cada usuário
tem **uma** sessão, guardada cifrada no Redis. O cliente não informa ID de canal nem chave de nenhum provedor; só escaneia
o QR e escolhe o grupo na lista que o próprio WhatsApp devolve. Decisão do dono em 2026-11-27, **exceção** à regra
"só API oficial" do `CLAUDE.md`, restrita a este caminho e protegida por opt-in com termo de risco. Código em
`packages/backend/src/modules/zapi/`. Nome interno `zapi` mantido (rotas `/zapi`, enum `WHATSAPP_ZAPI`, colunas `zapi`).

> O WhatsApp Web não é a API oficial do WhatsApp. O WhatsApp pode banir números que o usam, mesmo seguindo as boas
> práticas. Tudo abaixo reduz o risco; nada o elimina. A parte jurídica está na seção 13 de `/terms`
> (`packages/frontend/src/app/terms/page.tsx`) e precisa de revisão de advogado antes de ir ao ar.

## Histórico: por que Baileys e não Omni

A versão anterior usava o **Omni Z-API** (canal por QR Code, com ID de canal e Secret Key por cliente). O Omni não
expõe listagem nem metadados de grupo, então o produto só conseguia **declarar** que o número era admin e que o grupo
era só-admin. Em 2026-11-27 o dono trocou o provedor por Baileys, que roda no próprio backend, não depende de conta em
terceiro e devolve os metadados do grupo. Com isso a regra deixou de ser declaração e passou a ser **verificada pelo
sistema**. Como o módulo é feito de portas (`ZapiGateway`, `SendThrottle`, repositórios), trocar o adaptador não muda as
regras de domínio.

## O que o produto faz (e o que não faz)

| Faz                                                                                                                                    | Não faz                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Publica texto (ou imagem com legenda) em **um grupo por conexão**                                                                      | **Ler conversas** de grupos nesta tela de envio: a leitura (monitor de ofertas) é outro módulo, com opt-in, limites e sem guardar texto de terceiros (ver [MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md) e [LGPD_MONITOR.md](LGPD_MONITOR.md)) |
| **Verifica** pelo WhatsApp que o número é administrador do grupo e que **só administradores falam**, na conexão, na reverificação e antes de cada publicação | Garantir que o grupo não muda depois: a regra é checada nesses momentos, não em tempo real                                              |
| Lista os grupos em que o número participa (até 200), com o motivo de cada grupo não servir                                              | Mostrar participantes, telefones ou qualquer membro do grupo                                                                              |
| Pareia o número por **QR Code** na própria tela, uma sessão por usuário                                                                | Garantir que o número não será bloqueado                                                                                                 |
| Aplica limites anti-banimento que o cliente não desliga                                                                                | Aceitar grupo que o número não administra: o cliente não consegue forçar a conexão                                                       |

## Fluxo do cliente

```mermaid
sequenceDiagram
  participant C as Cliente
  participant API as /zapi/*
  participant B as Sessão Baileys (backend)
  C->>API: POST /zapi/consent {acceptRisks:true}
  C->>API: POST /zapi/instance/pairing (repete a cada 6 s)
  API->>B: status da sessão do usuário
  B-->>API: QR Code (data URL) ou conectado
  API-->>C: QR Code até conectar; depois {connected:true, botPhone}
  C->>API: GET /zapi/groups
  API->>B: metadados dos grupos (cache de 60 s)
  API-->>C: grupos com `problems` (vazio = elegível)
  C->>API: POST /zapi/connections {label, groupId}
  API-->>C: 201, ou 422 com os motivos (grupo não existe, bot não é admin, grupo não é só-admin)
  Note over C,API: publicar = fluxo normal de posts (/automation/posts) apontando para a conexão
```

Publicar **não** tem rota própria: a conexão `WHATSAPP_ZAPI` entra como destino de um post comum e o `dispatch` chama o
`ZapiPublisher`. Por isso cota de publicações, fila BullMQ, retry e logs são os mesmos dos outros canais. Antes de cada
envio, o publisher refaz a verificação do grupo (ver "Limites anti-banimento").

## Rotas (todas em `/zapi`)

Autenticadas (JWT global) e protegidas por `PlanFeatureGuard` (plano com automação). Swagger: tag `zapi`.

| Método e rota                       | Para quê                                 | Notas                                                                                                                                  |
| ----------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /zapi/consent`                 | Estado do aceite                         | `{accepted, acceptedAt, acceptedTermsVersion, currentTermsVersion}`                                                                    |
| `POST /zapi/consent`                | Aceita o termo de risco                  | Corpo `{"acceptRisks": true}`; outro valor = 400. Auditado                                                                             |
| `GET /zapi/limits`                  | Limites do usuário                       | Teto do plano, por hora, intervalo, silêncio, aquecimento                                                                              |
| `POST /zapi/instance/pairing`       | Pareamento por QR Code                   | Sem corpo. Desconectado: `{connected:false, qrCode}` (data URL PNG/JPEG); conectado: `{connected:true, botPhone}`; 20/min (a tela repete a cada 6 s) |
| `GET /zapi/groups`                  | Grupos do número conectado               | `{groups:[{groupId, subject, problems[]}], truncated}`. `problems` vazio = elegível. Até 200 grupos; `truncated` avisa se houve corte. 10/min. Sem participantes nem telefones |
| `POST /zapi/connections`            | Conecta um grupo                         | Corpo `{label, groupId}`. 201; 403 sem termo/plano; 422 `{message, problems[]}` se o grupo não serve (ver códigos); 400 sem sessão conectada ou `groupId` inválido; 409 duplicado; 10/min |
| `GET /zapi/connections`             | Lista conexões                           | Sem credencial na resposta                                                                                                             |
| `POST /zapi/connections/:id/verify` | Reconfere a conexão agora                | `{approved, checkedAt, problems[]}`. Confere sessão **e** que o número segue admin com o grupo só-admin. Sem sessão: `approved:false` com `CHANNEL_DISCONNECTED` |
| `DELETE /zapi/connections/:id`      | Remove                                   | 409 se há envio agendado ou campanha ativa                                                                                             |

`POST /automation/connections` com `platform: WHATSAPP_ZAPI` responde **400**: o caminho genérico pularia termo,
verificação de grupo e limites.

Exemplo de conexão:

```json
POST /zapi/connections
{ "label": "Ofertas Tech", "groupId": "120363019502650977@g.us" }
```

Grupo que não serve (422):

```json
{
  "message": "O grupo não atende às condições para divulgar",
  "problems": [
    {
      "code": "GROUP_NOT_ADMIN_ONLY",
      "message": "Confirme que o grupo está configurado para que apenas administradores enviem mensagens"
    }
  ]
}
```

Códigos de `problems` (mesmos na conexão, na lista de grupos, na reverificação e antes do envio):

| Código | Quando | Mensagem |
| ------ | ------ | -------- |
| `GROUP_NOT_FOUND` | O número não participa do grupo informado | Confirme que o número conectado participa deste grupo |
| `BOT_NOT_ADMIN` | O número não é administrador do grupo | Confirme que o número conectado é administrador do grupo |
| `GROUP_NOT_ADMIN_ONLY` | O grupo permite que membros comuns enviem mensagens | Confirme que o grupo está configurado para que apenas administradores enviem mensagens |

O `groupId` aceito é o id do WhatsApp (`<dígitos>@g.us`) ou só os dígitos; grupos antigos têm um hífen no meio
(`<telefone>-<timestamp>@g.us`) e também são aceitos. O sistema grava sempre a forma canônica com `@g.us`. Outros
servidores (`@s.whatsapp.net`, `@lid`, `@newsletter`, `@broadcast`) são recusados com 400.

A data da verificação fica em `credential.verifiedAt` e **sem ela o publisher recusa a credencial**
(`parseZapiCredential`).

## Sessão WhatsApp (Baileys)

- **Uma sessão por usuário**, no processo do backend (`infrastructure/baileys-session.manager.ts`). O QR Code sai do
  Baileys e vai ao navegador como data URL; nada de chave de provedor.
- **Estado de autenticação cifrado no Redis**, chave `wa:auth:{userId}`, como um blob JSON cifrado (credenciais e
  chaves Signal) em `infrastructure/baileys-auth-state.ts`. Sem cifra, quem lê o Redis lê a sessão do WhatsApp.
- **Metadados dos grupos em cache de 60 s por usuário**, em memória (`groupFetchAllParticipating`). Listar, conectar,
  reverificar e publicar não repetem a consulta ao WhatsApp a cada chamada. O cache some quando a sessão fecha.
- **Identidade do número:** o Baileys 7 identifica participantes por LID ou por JID. O sistema compara o número
  conectado com cada participante por **igualdade exata** (id, LID e telefone, sem o sufixo de aparelho). Nunca por
  prefixo ou trecho, para que um id parecido não passe por admin.
- **Uma réplica do backend.** A sessão vive na memória do processo que a abriu: com duas réplicas, o pareamento e o envio
  podem cair em processos diferentes. `shortcut: sessões e cache de grupos em memória de uma réplica, fixar o usuário a
  uma ou usar lock distribuído e cache compartilhado, ao escalar o backend`.
- **Imagem:** o servidor baixa a URL da imagem (`infrastructure/baileys.gateway.ts`) e envia os bytes. Só aceita
  `https` com host público (localhost e IP literal ficam de fora, para não atingir a rede interna), `content-type`
  `image/*` e até 5 MB. Qualquer outro caso envia só o texto.
- Desconexão do celular ou WhatsApp que recusa a sessão: a mensagem pede para escanear o QR Code de novo.

## Limites anti-banimento

Espaçamento e cotas mais conservadoras que o uso humano comum, pois o WhatsApp Web não tem limite oficial para
automação. Impostos pelo sistema, em **todo** envio e na ordem abaixo (cada recusa não gasta a cota seguinte):

| #   | Regra                                                     | Padrão                      | Ajuste                                            | Ao estourar                                                   |
| --- | --------------------------------------------------------- | --------------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| 1   | Termo de risco aceito                                     | obrigatório                 | —                                                 | falha, sem retry                                              |
| 2   | Silêncio noturno (Brasília)                               | 22h às 7h                   | `ZAPI_QUIET_START_HOUR`, `ZAPI_QUIET_END_HOUR`    | falha, sem retry                                              |
| 3   | Grupo ainda elegível (número admin + grupo só-admin)      | sempre                      | —                                                 | falha, sem envio e sem gastar cota; o motivo aparece no post  |
| 3b  | Texto repetido: o mesmo texto não vai 2x ao mesmo grupo em 24 h | 24 h                  | `ZAPI_DUPLICATE_WINDOW_HOURS` (1 a 168)           | falha, sem retry, sem gastar cota; varie o texto              |
| 3c  | Texto espalhado: o mesmo texto não vai a mais de 3 grupos do mesmo número em 60 min | 3 grupos / 60 min | `ZAPI_SPREAD_MAX_GROUPS` (1 a 20), `ZAPI_SPREAD_WINDOW_MINUTES` (5 a 1440) | adiado com retry até a janela liberar, sem gastar cota |
| 4   | Teto diário do plano (soma de todas as conexões do usuário) | `Plan.maxZapiSendsPerDay` | seed/plano                                        | falha, sem retry                                              |
| 5   | Aquecimento: número novo na nossa base                    | 10/dia nos 3 primeiros dias | `DEFAULT_SEND_POLICY`                             | falha, sem retry                                              |
| 6   | Teto por hora por conexão                                 | 10                          | `ZAPI_HOURLY_CAP`                                 | falha, sem retry                                              |
| 7   | Intervalo mínimo por conexão + variação aleatória         | 90 s + 0 a 60 s             | `ZAPI_MIN_GAP_SECONDS`, `ZAPI_GAP_JITTER_SECONDS` | espera até `ZAPI_MAX_WAIT_SECONDS` (30 s); acima disso, retry |

- **Silêncio noturno em teste local:** o silêncio vale para todo envio, inclusive de teste. Para testar fora do horário,
  ponha `ZAPI_QUIET_START_HOUR=0` e `ZAPI_QUIET_END_HOUR=0` no `.env` do backend e reinicie (a janela vazia desliga o
  silêncio). **Nunca em produção**: é uma proteção contra banimento do número do cliente.
- **Falha fechado:** Redis fora do ar = não envia (retry), nunca "envia sem proteção". Falha ao consultar o grupo
  também não envia.
- **Regra de texto repetido (BR-CHAN-018):** mensagem idêntica enviada em massa é um sinal clássico de spam para o
  WhatsApp. O texto é normalizado (sem diferença de maiúsculas ou espaços; **link diferente = mensagem diferente**) e
  vira um hash `sha256`. Só o hash fica no Redis (`zapi:c:<canal>:dup:<grupo>:<hash>` e `zapi:c:<canal>:spread:<hash>`),
  com validade igual à janela: **o texto nunca é guardado**. A checagem vem depois da do grupo e antes da cota; o
  registro só acontece **depois** de um envio bem-sucedido, para que um envio que falhou possa ser repetido.
  `shortcut: checar e registrar são dois passos no Redis, então dois posts iguais simultâneos podem passar juntos; o
  intervalo mínimo entre envios do canal os serializa na prática; mover para Lua se precisar de garantia estrita`.
  A mensagem de adiamento fala em "última hora" mesmo se `ZAPI_SPREAD_WINDOW_MINUTES` for mudado.
- `GET /zapi/limits` devolve `contentRules` (`duplicateWindowHours`, `spreadMaxGroups`, `spreadWindowMinutes`) e a tela
  mostra a regra no card "Proteção do número", em 7 idiomas.
- **Por que checar o grupo antes de enviar:** o admin pode ser removido ou o grupo pode voltar a aceitar mensagens de
  membros depois da conexão. Sem essa checagem, o sistema publicaria num grupo em que o cliente já não tem permissão.
  Como os metadados ficam em cache por 60 s, uma perda de admin pode ser percebida com **até 1 minuto de atraso**.
  É o custo de não consultar o WhatsApp a cada envio.
- "Falha, sem retry" porque repetir em segundos não resolve; o dono vê o motivo no post.
- O contador do dia usa o **dia de Brasília**, não o do servidor.
- Valores de plano (`maxZapiSendsPerDay`: FREE 0, Iniciante 0, Profissional 60, Agência 150, Enterprise 300) são
  **provisórios**; quem define é o dono. Plano com `0` não usa o recurso (403).
- Variar o texto entre grupos agora é **imposto** pela regra de texto repetido (3b e 3c); além do mínimo, a tela orienta o
  cliente a variar a mensagem.

## Arquitetura (DDD em camadas)

```
modules/zapi/
├─ domain/            regras puras, sem Nest/Prisma/HTTP/Baileys (testáveis só com jest)
│  ├─ zapi.types.ts           linguagem do domínio (canal = sessão do usuário, credencial, grupo, resultado)
│  ├─ zapi-credential.ts      formatos válidos, canonicalGroupId e parse da credencial
│  ├─ group-policy.ts         REGRA: número admin + grupo só-admin (findGroupProblems, mensagens)
│  ├─ send-policy.ts          REGRAS: silêncio, aquecimento, jitter, política padrão
│  └─ zapi.ports.ts           portas: ZapiGateway, SendThrottle, ZapiConnectionRepository, ZapiConsentRepository
├─ application/       casos de uso (orquestram portas; sem HTTP nem banco)
│  ├─ zapi-access.service.ts       termo + plano + teto > 0; consent; limites
│  ├─ zapi-connection.service.ts   parear, listar grupos, conectar, verificar, remover
│  ├─ zapi-send.service.ts         a pipeline de publicação (ordem da tabela acima)
│  └─ zapi-messages.ts             textos ao usuário (fixos, nunca corpo de terceiro)
├─ infrastructure/    adaptadores das portas
│  ├─ baileys.gateway.ts           ZapiGateway com Baileys (QR, grupos, envio, download de imagem)
│  ├─ baileys-group.mapper.ts      metadados do Baileys → ZapiGroupInfo (função pura, identidade exata)
│  ├─ baileys-session.manager.ts   uma sessão por usuário e cache de grupos, em memória do processo
│  ├─ baileys-auth-state.ts        estado de autenticação cifrado no Redis (wa:auth:{userId})
│  ├─ redis-send-throttle.ts       tetos e intervalo atômicos (script Lua)
│  ├─ prisma-zapi-connection.repository.ts   SocialConnection + cifra da credencial
│  ├─ prisma-zapi-consent.repository.ts
│  └─ zapi-policy.provider.ts      env ZAPI_* → política
├─ presentation/      controller + DTOs (só traduz HTTP)
├─ zapi.publisher.ts  adaptador para o contrato SocialPublisher do automation
└─ zapi.module.ts     liga porta → adaptador (`useClass`)
```

Regra de dependência: `domain` não importa nada de fora; `application` importa `domain`; `infrastructure` e
`presentation` importam `domain`/`application`. O módulo é o único lugar que escolhe qual adaptador atende cada porta.

### Como mudar sem medo (receitas)

| Quero…                                                                    | Mexa só em…                                                                                                                                                          |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mudar a regra de grupo (admin, só-admin, outra condição)                  | `domain/group-policy.ts` (`findGroupProblems`); os testes e as mensagens seguem daí                                                                                  |
| Ler outro dado do grupo                                                   | `domain/zapi.types.ts` (`ZapiGroupInfo`) + `infrastructure/baileys-group.mapper.ts`                                                                                  |
| Trocar o Baileys por outro cliente                                        | nova classe que estende `ZapiGateway` e trocar o `useClass`; a sessão, o cache e o auth state ficam em `infrastructure/`                                             |
| Mudar horário, aquecimento ou limites padrão                              | `domain/send-policy.ts` (`DEFAULT_SEND_POLICY`) ou as env `ZAPI_*`                                                                                                   |
| Trocar a ordem ou acrescentar um passo antes de enviar                    | `application/zapi-send.service.ts`                                                                                                                                   |
| Trocar Redis por outro mecanismo de limite                                | nova classe que estende `SendThrottle`; trocar o `useClass`                                                                                                          |
| Guardar conexões em outra tabela                                          | nova classe que estende `ZapiConnectionRepository`                                                                                                                   |
| Mudar uma mensagem de erro                                                | `application/zapi-messages.ts` e `domain/group-policy.ts` (mensagens de `problems`)                                                                                  |
| Novo campo na conexão                                                     | `domain/zapi.types.ts` + `zapi-credential.ts` (os testes apontam o resto)                                                                                            |

## Dados e segurança

- Credencial (`groupId` canônico, `verifiedAt`, `botPhone`) vai em `SocialConnection.credential`, **cifrada**
  (`CredentialCryptoService`, AES-256-GCM), e nunca é devolvida por rota nenhuma.
- **Nome do grupo (`subject`) não é guardado.** Ele aparece só na resposta de `GET /zapi/groups`, para o dono da sessão.
  É dado de terceiro (LGPD): não vai para banco, log nem cache persistente.
- O estado de autenticação do WhatsApp (credenciais e chaves Signal) fica no Redis em `wa:auth:{userId}`, **cifrado**
  com a mesma cifra do projeto. Quem tiver esse blob decifrado controla o número: tratar como segredo.
- O QR Code só chega ao navegador como data URL **PNG/JPEG** em base64 (qualquer outro valor é descartado).
- Todas as consultas de conexão e de sessão são escopadas por `userId`; conexão alheia responde 404.
- Mensagens de erro são fixas e nossas; nada do WhatsApp é repassado ao cliente.
- Migration `20261118120000_whatsapp_zapi`: valor `WHATSAPP_ZAPI` no enum `SocialPlatform`, coluna
  `Plan.maxZapiSendsPerDay` (default 0) e tabela `ZapiConsent` (um aceite por usuário, com a versão dos termos).
- Auditoria: `ZAPI_CONSENT_ACCEPTED`, `SOCIAL_CONNECTION_CREATED`, `SOCIAL_CONNECTION_REVOKED`.
- Nenhum segredo no código. Não há chave de provedor para configurar: a sessão nasce do QR Code de cada usuário.

## Variáveis de ambiente

Só os limites: `ZAPI_QUIET_START_HOUR`, `ZAPI_QUIET_END_HOUR`, `ZAPI_MIN_GAP_SECONDS`, `ZAPI_GAP_JITTER_SECONDS`,
`ZAPI_HOURLY_CAP`, `ZAPI_MAX_WAIT_SECONDS` (ver `docs/ENVIRONMENT_VARIABLES.md`). Declaradas em
`packages/backend/src/config/env.schema.ts`.

## Limites conhecidos e pendências

- **Tela:** `/bots/whatsapp` lista os grupos de `GET /zapi/groups` (grupo que não serve aparece desativado, com o
  motivo) e envia só `{label, groupId}`. Testada com Jest (API simulada); falta ver no navegador com um número real.
- **Credenciais antigas:** conexões criadas com a declaração (`adminDeclaredAt`) deixam de ser válidas. Quem já conectou
  precisa reconectar o grupo. Hoje só existem em desenvolvimento.
- **Monitor de ofertas:** o módulo `offer-monitor` lê grupos pelo ouvinte de `messages.upsert` desta mesma sessão
  Baileys (sem Omni; ver [MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md)). A trava "grupo de origem não pode ser o de
  destino" compara os ids pelo núcleo numérico (`isSameGroup`), porque monitores antigos guardam a origem como
  `…-group` e o destino é gravado como `…@g.us`. O monitor lê o `groupId` do destino com `parseZapiCredential`:
  credencial antiga, sem `verifiedAt`, devolve `null` e a trava não vê o destino até reconectar.
- **Catálogo comercial:** os planos Start/Plus/Pro/Master (1/3/5/10 grupos) do dono ainda **não** estão no seed nem na
  Stripe; exige novo tier e novos prices (ver `docs/PAYMENTS.md`). Hoje os grupos seguem `maxSocialConnections`.
- **Agendar "ao longo do dia":** o espaçamento é imposto no envio (intervalo + tetos). Distribuir um lote em horários
  automaticamente (o "melhor horário") é outra etapa.
- **Risco de banimento:** WhatsApp Web não é API oficial; o número pode ser banido a qualquer momento. A verificação de
  admin reduz o risco de publicar onde não se deve, não o risco de banimento.
- **Uma réplica:** ver seção "Sessão WhatsApp (Baileys)".

## Verificação

```bash
cd packages/backend
node ../../node_modules/jest/bin/jest.js zapi --maxWorkers=1   # domínio, mapper, aplicação, gateway Baileys, auth no Redis
node node_modules/.bin/tsc --noEmit -p tsconfig.json
```

Os testes automatizados usam Baileys, `fetch` e Redis simulados: **não** provam o comportamento real do WhatsApp. A prova
é um teste manual com um número real: parear por QR Code, listar os grupos, conectar um grupo de teste (com o número
admin e grupo só-admin) e enviar uma mensagem. Testar também um grupo em que o número **não** é admin, para ver o 422.
