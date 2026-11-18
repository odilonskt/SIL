# WhatsApp em grupos pelo Omni Z-API

Recurso **opcional e não oficial**: o cliente divulga produtos de afiliado em grupos de WhatsApp usando o próprio canal
de **WhatsApp por QR Code** do [Omni Z-API](https://developer.omni.z-api.io). Decisão do dono em 2026-11-18, **exceção**
à regra "só API oficial" do `CLAUDE.md`, restrita a este caminho e protegida por opt-in com termo de risco. Código em
`packages/backend/src/modules/zapi/`; change OpenSpec `add-zapi-whatsapp-groups`.

> O canal por QR Code **não** é a API oficial do WhatsApp. O WhatsApp pode banir números que o usam, mesmo seguindo as
> boas práticas. Tudo abaixo reduz o risco; nada o elimina. A parte jurídica está na seção 13 de `/terms`
> (`packages/frontend/src/app/terms/page.tsx`) e precisa de revisão de advogado antes de ir ao ar.

## Histórico: por que Omni e não a Z-API clássica

A primeira versão do PR usava a **Z-API clássica** (`api.z-api.io/instances/{id}/token/{token}`, cabeçalho
`Client-Token`), que oferece listar grupos, ler admins e `adminOnlyMessage`. O dono só tem conta no **Omni**
(`api.omni.z-api.io`, autenticação por Secret Key). O Omni **não** expõe isso: na documentação dele, "buscar grupos",
metadados leves e configurações de grupo estão "não suportado", e "metadados do grupo" está "em desenvolvimento"
([limitações](https://developer.omni.z-api.io/z-api/limitations.md)); também não há documentação de envio para grupo.
Por decisão do dono, o produto passou a usar o Omni **com declaração do cliente** no lugar da verificação (ver abaixo).
Como o módulo é feito de portas (`ZapiGateway`), voltar à verificação real quando o Omni liberar, ou usar a Z-API
clássica, é trocar um adaptador.

## O que o produto faz (e o que não faz)

| Faz                                                                                                                      | Não faz                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Publica texto (ou imagem com legenda) em **um grupo por conexão**                                                        | **Ler conversas** de grupos nesta tela de envio: a leitura (monitor de ofertas) é outro módulo, liberada pelo dono em 2026-11-18, com opt-in, limites e sem guardar texto de terceiros (ver [MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md) e [LGPD_MONITOR.md](LGPD_MONITOR.md)) |
| Exige que o cliente **declare** que o número é administrador do grupo e que **só administradores falam** (guarda a data) | **Verificar** essas duas condições: o Omni não permite hoje. A regra é do cliente, não do sistema                                  |
| Pareia o número por **QR Code** na própria tela                                                                          | Listar os grupos do cliente (o Omni não lista: o cliente informa o identificador do grupo)                                         |
| Aplica limites anti-banimento que o cliente não desliga                                                                  | Garantir que o número não será bloqueado                                                                                           |
| Usa o canal e a Secret Key do **próprio cliente**                                                                        | Revender canal nosso (fica para depois)                                                                                            |

> **Atenção, Secret Key:** no Omni a Secret Key é da conta inteira (todas as APIs), não só de um canal. Guardamos
> criptografada e só a usamos para o canal informado, mas o cliente deve saber que ela dá acesso à conta dele no Omni
> (a tela avisa). O Omni não documenta chave restrita a um canal.

## Fluxo do cliente

```mermaid
sequenceDiagram
  participant C as Cliente
  participant API as /zapi/*
  participant O as Omni Z-API
  C->>API: POST /zapi/consent {acceptRisks:true}
  C->>API: POST /zapi/instance/pairing {channelId, secretKey} (repete a cada 6 s)
  API->>O: GET /v1/channels/{id} (conectado? tipo?)
  API->>O: GET /v1/channels/{id}/zapi/qr-code/image
  API-->>C: QR Code (data URL) ate conectar
  C->>API: POST /zapi/connections {label, groupId, botIsAdmin, adminOnlyMessages, credenciais}
  API-->>C: 201 (credencial cifrada) ou 422 se faltou declarar
  Note over C,API: publicar = fluxo normal de posts (/automation/posts) apontando para a conexão
```

Publicar **não** tem rota própria: a conexão `WHATSAPP_ZAPI` entra como destino de um post comum e o `dispatch` chama o
`ZapiPublisher`. Por isso cota de publicações, fila BullMQ, retry e logs são os mesmos dos outros canais.

## Rotas (todas em `/zapi`, só estas tocam o Omni)

Autenticadas (JWT global) e protegidas por `PlanFeatureGuard` (plano com automação). Swagger: tag `zapi`.

| Método e rota                       | Para quê                                | Notas                                                                                                                                                                                                                      |
| ----------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /zapi/consent`                 | Estado do aceite                        | `{accepted, acceptedAt, acceptedTermsVersion, currentTermsVersion}`                                                                                                                                                        |
| `POST /zapi/consent`                | Aceita o termo de risco                 | Corpo `{"acceptRisks": true}`; outro valor = 400. Auditado                                                                                                                                                                 |
| `GET /zapi/limits`                  | Limites do usuário                      | Teto do plano, por hora, intervalo, silêncio, aquecimento                                                                                                                                                                  |
| `POST /zapi/instance/pairing`       | Pareamento por QR Code                  | 200; desconectado: `{connected:false, qrCode}` (data URL PNG/JPEG validada); conectado: `{connected:true, botPhone}`; 400 se o canal não é `Z_API_WHATSAPP`; **não grava** a Secret Key; 20/min (a tela repete a cada 6 s) |
| `POST /zapi/connections`            | Conecta um grupo                        | 201; 403 sem termo/plano; 422 sem as duas declarações; 400 canal desconectado/inexistente/chave recusada; 409 duplicado; 10/min                                                                                            |
| `GET /zapi/connections`             | Lista conexões                          | Sem credencial na resposta                                                                                                                                                                                                 |
| `POST /zapi/connections/:id/verify` | Reconfere se o canal continua conectado | `{approved, adminDeclaredAt, problems[]}`; **não** reverifica admin do grupo (o Omni não permite)                                                                                                                          |
| `DELETE /zapi/connections/:id`      | Remove                                  | 409 se há envio agendado ou campanha ativa                                                                                                                                                                                 |

`POST /automation/connections` com `platform: WHATSAPP_ZAPI` responde **400**: o caminho genérico pularia termo,
declaração e limites.

Exemplo de conexão:

```json
POST /zapi/connections
{ "label": "Ofertas Tech", "groupId": "120363019502650977-group",
  "channelId": "01A1F010D9C572D689572F5FED92B031", "secretKey": "<Secret Key do Omni>",
  "botIsAdmin": true, "adminOnlyMessages": true }
```

Sem as duas declarações (422):

```json
{
  "message": "Confirme as duas condições do grupo para divulgar",
  "problems": [
    {
      "code": "GROUP_NOT_ADMIN_ONLY_DECLARED",
      "message": "Confirme que o grupo está configurado para que apenas administradores enviem mensagens"
    }
  ]
}
```

Códigos: `BOT_NOT_ADMIN_DECLARED`, `GROUP_NOT_ADMIN_ONLY_DECLARED`. A data da declaração fica em
`credential.adminDeclaredAt` e **sem ela o publisher recusa a credencial** (`parseZapiCredential`).

## Limites anti-banimento

Boas práticas da Z-API ([guia](https://developer.z-api.io/en/tips/best-practices)): intervalo mínimo de ~5 min, ~10
envios/dia para número novo, horário comercial, variar o texto. Nós impomos, em **todo** envio e na ordem abaixo (cada
recusa não gasta a cota seguinte):

| #   | Regra                                                     | Padrão                      | Ajuste                                            | Ao estourar                                                   |
| --- | --------------------------------------------------------- | --------------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| 1   | Termo de risco aceito                                     | obrigatório                 | —                                                 | falha, sem retry                                              |
| 2   | Silêncio noturno (Brasília)                               | 22h às 7h                   | `ZAPI_QUIET_START_HOUR`, `ZAPI_QUIET_END_HOUR`    | falha, sem retry                                              |
| 3   | Teto diário do plano (soma de todos os canais do usuário) | `Plan.maxZapiSendsPerDay`   | seed/plano                                        | falha, sem retry                                              |
| 4   | Aquecimento: número novo na nossa base                    | 10/dia nos 3 primeiros dias | `DEFAULT_SEND_POLICY`                             | falha, sem retry                                              |
| 5   | Teto por hora por canal                                   | 10                          | `ZAPI_HOURLY_CAP`                                 | falha, sem retry                                              |
| 6   | Intervalo mínimo por canal + variação aleatória           | 90 s + 0 a 60 s             | `ZAPI_MIN_GAP_SECONDS`, `ZAPI_GAP_JITTER_SECONDS` | espera até `ZAPI_MAX_WAIT_SECONDS` (30 s); acima disso, retry |

- O Omni **não** tem `delayMessage`/"digitando" na chamada (a Z-API clássica tinha): o espaçamento é todo nosso.
- **Falha fechado:** Redis fora do ar = não envia (retry), nunca "envia sem proteção".
- "Falha, sem retry" porque repetir em segundos não resolve; o dono vê o motivo no post.
- O contador do dia usa o **dia de Brasília**, não o do servidor.
- Valores de plano (`maxZapiSendsPerDay`: FREE 0, Iniciante 0, Profissional 60, Agência 150, Enterprise 300) são
  **provisórios**; quem define é o dono. Plano com `0` não usa o recurso (403).
- Variar o texto entre grupos é recomendação que o sistema **não** impõe; a tela deve orientar o cliente.

## Arquitetura (DDD em camadas)

```
modules/zapi/
├─ domain/            regras puras, sem Nest/Prisma/HTTP (testáveis só com jest)
│  ├─ zapi.types.ts           linguagem do domínio (canal, credencial, resultado)
│  ├─ zapi-credential.ts      formatos válidos (anti path/header-injection) e parse da credencial
│  ├─ group-eligibility.ts    REGRA: bot admin + só admin fala (hoje por declaração)
│  ├─ send-policy.ts          REGRAS: silêncio, aquecimento, jitter, política padrão
│  └─ zapi.ports.ts           portas: ZapiGateway, SendThrottle, ZapiConnectionRepository, ZapiConsentRepository
├─ application/       casos de uso (orquestram portas; sem HTTP nem banco)
│  ├─ zapi-access.service.ts       termo + plano + teto > 0; consent; limites
│  ├─ zapi-connection.service.ts   parear, conectar, listar, verificar, remover
│  ├─ zapi-send.service.ts         a pipeline de publicação (ordem da tabela acima)
│  └─ zapi-messages.ts             textos ao usuário (fixos, nunca corpo de terceiro)
├─ infrastructure/    adaptadores das portas
│  ├─ zapi-http.gateway.ts         HTTP do Omni (host fixo)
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
| Voltar a **verificar** o grupo quando o Omni liberar "metadados do grupo" | `ZapiGateway` (método novo) + `infrastructure/zapi-http.gateway.ts` + `domain/group-eligibility.ts`; chamar em `zapi-connection.service.ts` e `zapi-send.service.ts` |
| Usar a Z-API clássica de novo                                             | nova classe que estende `ZapiGateway` (o histórico acima descreve os endpoints) e trocar o `useClass`                                                                |
| Mudar horário, aquecimento ou limites padrão                              | `domain/send-policy.ts` (`DEFAULT_SEND_POLICY`) ou as env `ZAPI_*`                                                                                                   |
| Trocar a ordem ou acrescentar um passo antes de enviar                    | `application/zapi-send.service.ts`                                                                                                                                   |
| Trocar Redis por outro mecanismo de limite                                | nova classe que estende `SendThrottle`; trocar o `useClass`                                                                                                          |
| Guardar conexões em outra tabela                                          | nova classe que estende `ZapiConnectionRepository`                                                                                                                   |
| Mudar uma mensagem de erro                                                | `application/zapi-messages.ts`                                                                                                                                       |
| Novo campo na conexão                                                     | `domain/zapi.types.ts` + `zapi-credential.ts` (os testes apontam o resto)                                                                                            |

## Dados e segurança

- Credencial (`channelId`, `secretKey`, `groupId`, `adminDeclaredAt`, `botPhone`) vai em `SocialConnection.credential`,
  **cifrada** (`CredentialCryptoService`, AES-256-GCM), e nunca é devolvida por rota nenhuma.
- `channelId` entra no **caminho** da URL: só alfanumérico (e vai com `encodeURIComponent`). A Secret Key vai em
  cabeçalho: sem espaço nem quebra de linha (sem injeção de cabeçalho). Host fixo `https://api.omni.z-api.io` (sem SSRF).
  Validação única em `domain/zapi-credential.ts`, usada pelos DTOs, pelo gateway e pelo publisher.
- O QR Code só chega ao navegador como data URL **PNG/JPEG** em base64 (qualquer outro valor é descartado).
- Todas as consultas de conexão são escopadas por `userId`; conexão alheia responde 404.
- Mensagens de erro são fixas e nossas; corpo de resposta do Omni nunca é repassado (só o `subCode` fixo
  `CHANNEL_DISCONNECTED` é reconhecido).
- Migration `20261118120000_whatsapp_zapi`: valor `WHATSAPP_ZAPI` no enum `SocialPlatform`, coluna
  `Plan.maxZapiSendsPerDay` (default 0) e tabela `ZapiConsent` (um aceite por usuário, com a versão dos termos).
- Auditoria: `ZAPI_CONSENT_ACCEPTED`, `SOCIAL_CONNECTION_CREATED`, `SOCIAL_CONNECTION_REVOKED`.
- **Nunca** colocar Secret Key no código ou em arquivo solto; só no `.env` do operador (teste de fumaça), ou digitada na
  tela de conexão. Uma chave que apareceu em chat ou log deve ser **regenerada** em Segurança no painel do Omni.

## Endpoints do Omni usados

Base `https://api.omni.z-api.io`, `Authorization: Bearer <Secret Key>`:

| Uso                | Chamada                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Estado do canal    | `GET /v1/channels/{channelId}` → `type` (`Z_API_WHATSAPP`), `whatsappConnected`, `phoneConnected`, `phoneNumberConnected`  |
| QR Code            | `GET /v1/channels/{channelId}/zapi/qr-code/image` → `{qrcode, connected}`                                                  |
| Enviar texto       | `POST /v1/channels/{channelId}/messages` `{recipient:{identifier}, content:{type:"TEXT", body:{message}}}` → `{messageId}` |
| Enviar imagem      | idem com `content:{type:"IMAGE", attachments:[{url, caption}]}`                                                            |
| Canal desconectado | `422` com `subCode: CHANNEL_DISCONNECTED` (a mensagem não é guardada)                                                      |

**Não exercitado contra um canal real neste repositório:** em especial se `recipient.identifier` aceita o identificador
de um **grupo** (a documentação do Omni só mostra telefone) e qual é o formato desse identificador. Conferir no
primeiro teste de ponta a ponta (abaixo). Se o Omni recusar grupo, o recurso não funciona por este provedor.

## Limites conhecidos e pendências

- **Tela**: `/bots/whatsapp` (link na tela de Bots), em `packages/frontend/src/components/zapi/`: termo de risco, ID do
  canal + Secret Key e QR Code, grupo (identificador digitado + as duas confirmações), grupos conectados (verificar /
  remover) e limites. As credenciais ficam só em memória no navegador. Só em português por enquanto (sem chaves de
  i18n). Não foi aberta num navegador real: testada com Jest (API simulada).
- **Catálogo comercial:** os planos Start/Plus/Pro/Master (1/3/5/10 grupos) do dono ainda **não** estão no seed nem na
  Stripe; exige novo tier e novos prices (ver `docs/PAYMENTS.md`). Hoje os grupos seguem `maxSocialConnections`.
- **Agendar "ao longo do dia":** o espaçamento é imposto no envio (intervalo + tetos). Distribuir um lote em horários
  automaticamente (o "melhor horário") é outra etapa.
- **Canal revendido** (nosso) em planos maiores: não implementado.
- **Monitor de grupos:** fora do escopo, por decisão (lê conversa de terceiros).
- **Sem verificação de admin/só-admin:** vale a declaração do cliente; se ele mentir ou mudar o grupo depois, o sistema
  não percebe (o Omni não permite). Registrado nos termos.

## Verificação

```bash
cd packages/backend
node ../../node_modules/jest/bin/jest.js zapi --maxWorkers=1   # domínio, aplicação, gateway, guarda Redis
node node_modules/.bin/tsc --noEmit -p tsconfig.json
cd ../frontend && node_modules/.bin/jest --testPathPatterns=components/zapi
```

Teste de ponta a ponta com um canal **real** (`packages/backend/prisma/scripts/zapi-smoke.ts`): usa o mesmo gateway do
módulo. Por padrão **só lê** (estado, tipo e número do canal e, se desconectado, o QR Code). Com `ZAPI_SMOKE_GROUP_ID`
e `ZAPI_SMOKE_SEND=1` manda **uma** mensagem de teste ao grupo (pula a guarda Redis de propósito e respeita o silêncio
noturno). Não imprime credencial. Rode a partir de `packages/backend`, com as variáveis no seu `.env` local (nunca no
repositório):

```bash
# obrigatórias: ZAPI_SMOKE_CHANNEL_ID, ZAPI_SMOKE_SECRET_KEY
# opcionais:    ZAPI_SMOKE_GROUP_ID=<identificador do grupo>   ZAPI_SMOKE_SEND=1
node --env-file=.env node_modules/.bin/ts-node --transpile-only prisma/scripts/zapi-smoke.ts
```

Os testes automatizados (Jest) usam `fetch` e Redis simulados: **não** provam o contrato real do Omni; o script acima
prova.
