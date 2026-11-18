# WhatsApp em grupos pela Z-API

Recurso **opcional e não oficial**: o cliente divulga produtos de afiliado em grupos de WhatsApp usando a própria
instância da [Z-API](https://developer.z-api.io). Decisão do dono em 2026-11-18, **exceção** à regra "só API oficial"
do `CLAUDE.md`, restrita a este caminho e protegida por opt-in com termo de risco. Código em
`packages/backend/src/modules/zapi/`; change OpenSpec `add-zapi-whatsapp-groups`.

> A Z-API **não** é a API oficial do WhatsApp. O WhatsApp pode banir números que a usam, mesmo seguindo as boas
> práticas. Tudo abaixo reduz o risco; nada o elimina. A parte jurídica está na seção 13 de `/terms`
> (`packages/frontend/src/app/terms/page.tsx`) e precisa de revisão de advogado antes de ir ao ar.

## O que o produto faz (e o que não faz)

| Faz                                                                            | Não faz                                                                                                                            |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Publica texto (ou imagem com legenda) em **um grupo por conexão**              | **Ler ou monitorar** conversas de grupos (o "monitor de grupos" dos concorrentes): continua proibido (LGPD, conversa de terceiros) |
| Só conecta grupo onde o **bot é administrador** e **só administradores falam** | Entrar em grupos, criar grupos, adicionar membros                                                                                  |
| Confere essas duas condições ao conectar **e antes de cada envio**             | Revender instância nossa (hoje só a **instância própria** do cliente; instância revendida fica para depois)                        |
| Aplica limites anti-banimento que o cliente não desliga                        | Garantir que o número não será bloqueado                                                                                           |

## Fluxo do cliente

```mermaid
sequenceDiagram
  participant C as Cliente
  participant API as /zapi/*
  participant Z as Z-API
  C->>API: POST /zapi/consent {acceptRisks:true}
  C->>API: POST /zapi/instance/pairing (repete a cada 6 s)
  API->>Z: status, qr-code/image
  API-->>C: QR Code (data URL) ate conectar
  C->>API: POST /zapi/groups/discover {instanceId, token, clientToken}
  API->>Z: status, device, groups
  API-->>C: número do bot + lista de grupos (nada gravado)
  C->>API: POST /zapi/connections {label, groupId, credenciais}
  API->>Z: group-metadata (bot admin? só admin fala?)
  API-->>C: 201 (credencial cifrada) ou 422 com os problemas
  Note over C,API: publicar = fluxo normal de posts (/automation/posts) apontando para a conexão
```

Publicar **não** tem rota própria: a conexão `WHATSAPP_ZAPI` entra como destino de um post comum e o `dispatch` chama o
`ZapiPublisher`. Por isso cota de publicações, fila BullMQ, retry e logs são os mesmos dos outros canais.

## Rotas (todas em `/zapi`, só estas tocam a Z-API)

Autenticadas (JWT global) e protegidas por `PlanFeatureGuard` (plano com automação). Swagger: tag `zapi`.

| Método e rota                       | Para quê                  | Notas                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /zapi/consent`                 | Estado do aceite          | `{accepted, acceptedAt, acceptedTermsVersion, currentTermsVersion}`                                                                                                                                                                                                                  |
| `POST /zapi/consent`                | Aceita o termo de risco   | Corpo `{"acceptRisks": true}`; qualquer outro valor = 400. Auditado                                                                                                                                                                                                                  |
| `GET /zapi/limits`                  | Limites do usuário        | Teto do plano, por hora, intervalo, silêncio, aquecimento                                                                                                                                                                                                                            |
| `POST /zapi/instance/pairing`       | Pareamento por QR Code    | 200; desconectada: `{connected:false, qrCode}` (data URL PNG/JPEG validada); conectada: `{connected:true, botPhone}`; aparelho com Passkey: `{connected:false, passkeyRequired:true}` (o desafio nunca sai do servidor); **não grava** credencial; 20/min (a tela repete a cada 6 s) |
| `POST /zapi/groups/discover`        | Lista grupos da instância | 200; **não grava** credencial; 10/min                                                                                                                                                                                                                                                |
| `POST /zapi/connections`            | Conecta um grupo          | 201; 403 sem termo/plano; 400 instância fora do ar; 422 grupo reprovado; 409 duplicado; 10/min                                                                                                                                                                                       |
| `GET /zapi/connections`             | Lista conexões            | Sem credencial na resposta                                                                                                                                                                                                                                                           |
| `POST /zapi/connections/:id/verify` | Reconfere o grupo agora   | `{approved, problems[]}`                                                                                                                                                                                                                                                             |
| `DELETE /zapi/connections/:id`      | Remove                    | 409 se há envio agendado ou campanha ativa                                                                                                                                                                                                                                           |

`POST /automation/connections` com `platform: WHATSAPP_ZAPI` responde **400**: o caminho genérico pularia termo,
verificação de grupo e limites.

Exemplo de conexão:

```json
POST /zapi/connections
{ "label": "Ofertas Tech", "groupId": "120363019502650977-group",
  "instanceId": "3C1A2B3C4D5E6F", "token": "A1B2C3D4E5F6A7B8", "clientToken": "Fabc123456" }
```

Resposta de grupo reprovado (422):

```json
{
  "message": "Este grupo ainda não atende às regras para divulgação",
  "problems": [
    {
      "code": "BOT_NOT_ADMIN",
      "message": "O número conectado à instância precisa ser administrador do grupo"
    }
  ]
}
```

Códigos: `BOT_NOT_IN_GROUP`, `BOT_NOT_ADMIN`, `GROUP_NOT_ADMIN_ONLY`.

## Limites anti-banimento

A Z-API recomenda intervalo mínimo de ~5 min entre envios, ~10 envios/dia para número novo, horário comercial e
variar o texto ([guia de boas práticas](https://developer.z-api.io/en/tips/best-practices)). Nós impomos, em **todo**
envio e na ordem abaixo (cada recusa não gasta a cota seguinte):

| #   | Regra                                                             | Padrão                      | Ajuste                                            | Ao estourar                                                   |
| --- | ----------------------------------------------------------------- | --------------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| 1   | Termo de risco aceito                                             | obrigatório                 | —                                                 | falha, sem retry                                              |
| 2   | Silêncio noturno (Brasília)                                       | 22h às 7h                   | `ZAPI_QUIET_START_HOUR`, `ZAPI_QUIET_END_HOUR`    | falha, sem retry                                              |
| 3   | Grupo ainda aprovado (bot admin + só admin fala)                  | obrigatório                 | —                                                 | falha, sem retry                                              |
| 4   | Teto diário do plano (soma de todas as instâncias do usuário)     | `Plan.maxZapiSendsPerDay`   | seed/plano                                        | falha, sem retry                                              |
| 5   | Aquecimento: número novo na nossa base                            | 10/dia nos 3 primeiros dias | `DEFAULT_SEND_POLICY`                             | falha, sem retry                                              |
| 6   | Teto por hora por instância                                       | 10                          | `ZAPI_HOURLY_CAP`                                 | falha, sem retry                                              |
| 7   | Intervalo mínimo por instância + variação aleatória               | 90 s + 0 a 60 s             | `ZAPI_MIN_GAP_SECONDS`, `ZAPI_GAP_JITTER_SECONDS` | espera até `ZAPI_MAX_WAIT_SECONDS` (30 s); acima disso, retry |
| 8   | `delayMessage` 3-12 s e `delayTyping` 2-6 s aleatórios na chamada | sempre                      | `zapi-send.service.ts`                            | —                                                             |

- **Falha fechado:** Redis fora do ar = não envia (retry), nunca "envia sem proteção".
- "Falha, sem retry" porque repetir em segundos não resolve; o dono vê o motivo no post em vez de uma fila escondida.
- O contador do dia usa o **dia de Brasília**, não o do servidor.
- Os valores de plano (`maxZapiSendsPerDay`: FREE 0, Iniciante 0, Profissional 60, Agência 150, Enterprise 300) são
  **provisórios**; quem define é o dono. Plano com `0` não usa Z-API (403).
- Variar o texto entre grupos é recomendação da Z-API que o sistema **não** impõe; a tela deve orientar o cliente.

## Arquitetura (DDD em camadas)

```
modules/zapi/
├─ domain/            regras puras, sem Nest/Prisma/HTTP (testáveis só com jest)
│  ├─ zapi.types.ts           linguagem do domínio (credencial, grupo, resultado)
│  ├─ zapi-credential.ts      formatos válidos (anti path-injection) e parse da credencial
│  ├─ group-eligibility.ts    REGRA: bot admin + só admin fala
│  ├─ send-policy.ts          REGRAS: silêncio, aquecimento, jitter, política padrão
│  └─ zapi.ports.ts           portas: ZapiGateway, SendThrottle, ZapiConnectionRepository, ZapiConsentRepository
├─ application/       casos de uso (orquestram portas; sem HTTP nem banco)
│  ├─ zapi-access.service.ts       termo + plano + teto > 0; consent; limites
│  ├─ zapi-connection.service.ts   descobrir, conectar, listar, verificar, remover
│  ├─ zapi-send.service.ts         a pipeline de publicação (ordem da tabela acima)
│  └─ zapi-messages.ts             textos ao usuário (fixos, nunca corpo de terceiro)
├─ infrastructure/    adaptadores das portas
│  ├─ zapi-http.gateway.ts         HTTP da Z-API (host fixo)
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

| Quero…                                                      | Mexa só em…                                                                         |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Mudar a regra de grupo aprovado (ex.: aceitar grupo aberto) | `domain/group-eligibility.ts` + `domain.spec.ts`                                    |
| Mudar horário, aquecimento ou limites padrão                | `domain/send-policy.ts` (`DEFAULT_SEND_POLICY`) ou as env `ZAPI_*`                  |
| Trocar a ordem ou acrescentar um passo antes de enviar      | `application/zapi-send.service.ts`                                                  |
| Trocar Redis por outro mecanismo de limite                  | nova classe que estende `SendThrottle`; trocar o `useClass` no módulo               |
| Mudar de Z-API para outro provedor                          | nova classe que estende `ZapiGateway`; trocar o `useClass`                          |
| Guardar conexões em outra tabela                            | nova classe que estende `ZapiConnectionRepository`                                  |
| Mudar uma mensagem de erro                                  | `application/zapi-messages.ts`                                                      |
| Novo campo na conexão                                       | `domain/zapi.types.ts` + `zapi-credential.ts` + conexão (os testes apontam o resto) |

## Dados e segurança

- Credencial (`instanceId`, `token`, `clientToken`, `groupId`, `botPhone`) vai em `SocialConnection.credential`,
  **cifrada** (`CredentialCryptoService`, AES-256-GCM), e nunca é devolvida por rota nenhuma.
- `instanceId` e `token` entram no **caminho** da URL: só alfanumérico (sem `/`, `.`, `?`). Host fixo
  `https://api.z-api.io` (sem SSRF). Validação única em `domain/zapi-credential.ts`, usada pelos DTOs e pelo gateway.
- Todas as consultas de conexão são escopadas por `userId`; conexão alheia responde 404.
- Mensagens de erro são fixas e nossas; corpo de resposta da Z-API nunca é repassado.
- Migration `20261118120000_whatsapp_zapi`: valor `WHATSAPP_ZAPI` no enum `SocialPlatform`, coluna
  `Plan.maxZapiSendsPerDay` (default 0) e tabela `ZapiConsent` (um aceite por usuário, com a versão dos termos).
- Auditoria: `ZAPI_CONSENT_ACCEPTED`, `SOCIAL_CONNECTION_CREATED`, `SOCIAL_CONNECTION_REVOKED`.
- Z-API não tem sandbox: **nunca** colocar Instance ID/token/Client-Token no código ou em arquivo solto; só no `.env`
  do operador, ou digitados na tela de conexão.

## Endpoints da Z-API usados

`GET status`, `GET device` (telefone do bot), `GET qr-code/image` (QR Code), `GET groups?page&pageSize`, `GET group-metadata/{groupId}`
(`adminOnlyMessage`, `participants[].isAdmin/isSuperAdmin`), `POST send-text`, `POST send-image`; base
`https://api.z-api.io/instances/{id}/token/{token}/…`, cabeçalho `Client-Token`.
Os caminhos de `groups`, `qr-code/image` e `send-image` seguem a documentação pública mas **ainda não foram exercitados contra uma
instância real** neste repositório: conferir no primeiro teste de ponta a ponta.

## Limites conhecidos e pendências

- **Tela**: `/bots/whatsapp` (link na tela de Bots), em `packages/frontend/src/components/zapi/`: termo de risco, credenciais da instância + QR Code, escolha do grupo, grupos conectados (verificar/remover) e limites. As credenciais ficam só em memória no navegador. Só em português por enquanto (sem chaves de i18n). Não foi aberta num navegador real: testada com Jest (api simulada).
- **Catálogo comercial:** os planos Start/Plus/Pro/Master (1/3/5/10 grupos) do dono ainda **não** estão no seed nem
  na Stripe; exige novo tier e novos prices (ver `docs/PAYMENTS.md`). Hoje os grupos seguem `maxSocialConnections`.
- **Agendar "ao longo do dia":** o espaçamento é imposto no envio (intervalo + tetos). Distribuir um lote em horários
  automaticamente (o "melhor horário") é outra etapa.
- **Instância revendida** (nossa) em planos maiores: não implementada.
- **Monitor de grupos:** fora do escopo, por decisão (lê conversa de terceiros).
- O número do bot é lido **na conexão**; se o cliente trocar o número da instância, o grupo passa a reprovar
  (`BOT_NOT_IN_GROUP`) e o cliente reconecta.

## Verificação

```bash
cd packages/backend
node ../../node_modules/jest/bin/jest.js zapi --maxWorkers=1   # domínio, aplicação, gateway, guarda Redis
node node_modules/.bin/tsc --noEmit -p tsconfig.json
```

Teste de ponta a ponta com uma instância **real** (`packages/backend/prisma/scripts/zapi-smoke.ts`): usa o mesmo gateway
e as mesmas regras do módulo. Por padrão **só lê** (status, número do bot, grupos, regra "bot admin + só admin fala" e,
se a instância estiver desconectada, o QR Code). Com `ZAPI_SMOKE_SEND=1` manda **uma** mensagem de teste ao grupo (pula
a guarda Redis de propósito e respeita o silêncio noturno). Não imprime credencial. Rode a partir de `packages/backend`,
com as variáveis no seu `.env` local (nunca no repositório):

```bash
# obrigatórias: ZAPI_SMOKE_INSTANCE_ID, ZAPI_SMOKE_TOKEN, ZAPI_SMOKE_CLIENT_TOKEN
# opcionais:    ZAPI_SMOKE_GROUP_ID=120363019502650977-group   ZAPI_SMOKE_SEND=1
node --env-file=.env node_modules/.bin/ts-node --transpile-only prisma/scripts/zapi-smoke.ts
```

Os testes automatizados (Jest) usam `fetch` e Redis simulados: **não** provam o contrato real da Z-API; o script acima prova.
