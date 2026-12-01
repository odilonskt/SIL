# WhatsApp em grupos por QR Code (Baileys)

Recurso **opcional e não oficial**: o cliente divulga produtos de afiliado em grupos de WhatsApp pelo número dele, lido
por **QR Code**. A conexão usa a biblioteca **Baileys** (WhatsApp Web, não oficial) rodando **no backend**: cada usuário
tem **uma** sessão, guardada cifrada no Redis. O cliente não informa ID de canal nem chave de nenhum provedor; só escaneia
o QR. Decisão do dono em 2026-11-27, **exceção** à regra "só API oficial" do `CLAUDE.md`, restrita a este caminho e
protegida por opt-in com termo de risco. Código em `packages/backend/src/modules/zapi/`. Nome interno `zapi` mantido
(rotas `/zapi`, enum `WHATSAPP_ZAPI`, colunas `zapi`).

> O WhatsApp Web não é a API oficial do WhatsApp. O WhatsApp pode banir números que o usam, mesmo seguindo as boas
> práticas. Tudo abaixo reduz o risco; nada o elimina. A parte jurídica está na seção 13 de `/terms`
> (`packages/frontend/src/app/terms/page.tsx`) e precisa de revisão de advogado antes de ir ao ar.

## Histórico: por que Baileys e não Omni

A versão anterior usava o **Omni Z-API** (canal por QR Code, com ID de canal e Secret Key por cliente). O Omni não
expõe listagem nem metadados de grupo e não documentava envio para grupo, então o produto passou a verificar só por
declaração do cliente (hoje o Baileys lê os grupos e a verificação voltou a ser do sistema). Em 2026-11-27 o dono trocou o provedor por Baileys, que roda no próprio backend e não depende de
conta em terceiro. Como o módulo é feito de portas (`ZapiGateway`, `SendThrottle`, repositórios), trocar o adaptador não
muda as regras de domínio.

## O que o produto faz (e o que não faz)

| Faz                                                                                                                                    | Não faz                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Publica texto (ou imagem com legenda) em **um grupo por conexão**                                                                      | **Ler conversas** de grupos nesta tela de envio: a leitura (monitor de ofertas) é outro módulo, com opt-in, limites e sem guardar texto de terceiros (ver [MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md) e [LGPD_MONITOR.md](LGPD_MONITOR.md)) |
| Lê no WhatsApp se o número é **administrador** do grupo e se **só administradores falam**, antes de conectar e ao reverificar       | Garantir que o grupo continue assim depois: quem mudar a configuração só é notado na próxima verificação                                 |
| Pareia o número por **QR Code** na própria tela, uma sessão por usuário, e **lista os grupos** que o número enxerga                    | Ler as mensagens dos grupos (isso é o monitor de ofertas, outro módulo)                                                                  |
| Aplica limites anti-banimento que o cliente não desliga                                                                                | Garantir que o número não será bloqueado                                                                                                 |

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
  API-->>C: grupos do número, cada um com {botIsAdmin, adminOnlyMessages, eligible}
  C->>API: POST /zapi/connections {label, groupId}
  API-->>C: 201, ou 422 se o WhatsApp mostra que não é admin ou que qualquer um fala
  Note over C,API: publicar = fluxo normal de posts (/automation/posts) apontando para a conexão
```

Publicar **não** tem rota própria: a conexão `WHATSAPP_ZAPI` entra como destino de um post comum e o `dispatch` chama o
`ZapiPublisher`. Por isso cota de publicações, fila BullMQ, retry e logs são os mesmos dos outros canais.

## Rotas (todas em `/zapi`)

Autenticadas (JWT global) e protegidas por `PlanFeatureGuard` (plano com automação). Swagger: tag `zapi`.

| Método e rota                       | Para quê                                | Notas                                                                                                                                  |
| ----------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /zapi/consent`                 | Estado do aceite                        | `{accepted, acceptedAt, acceptedTermsVersion, currentTermsVersion}`                                                                    |
| `POST /zapi/consent`                | Aceita o termo de risco                 | Corpo `{"acceptRisks": true}`; outro valor = 400. Auditado                                                                             |
| `GET /zapi/limits`                  | Limites do usuário                      | Teto do plano, por hora, intervalo, silêncio, aquecimento, `contentRules` (regra de texto repetido)                                                                              |
| `POST /zapi/instance/pairing`       | Pareamento por QR Code                  | Sem corpo. Desconectado: `{connected:false, qrCode}` (data URL PNG/JPEG); conectado: `{connected:true, botPhone}`; 20/min (a tela repete a cada 6 s) |
| `GET /zapi/groups`                  | Grupos que o número enxerga             | `[{id, name, size, botIsAdmin, adminOnlyMessages, eligible, alreadyConnected, problems[]}]`; 10/min; lista em cache por 10 s; 403 sem termo/plano; 400 sem sessão conectada |
| `POST /zapi/connections`            | Conecta um grupo                        | Corpo `{label, groupId}` (admin e só-admin-fala são lidos no WhatsApp). 201; 403 sem termo/plano; 422 se o grupo não aparece, o número não é admin ou qualquer um fala; 400 sem sessão conectada; 409 duplicado; 10/min |
| `GET /zapi/connections`             | Lista conexões                          | Sem credencial na resposta                                                                                                             |
| `POST /zapi/connections/:id/verify` | Reconfere sessão e grupo                 | `{approved, adminDeclaredAt, problems[]}`; reconfere a sessão **e** o grupo (admin e só-admin-fala)                                                           |
| `DELETE /zapi/connections/:id`      | Remove                                  | 409 se há envio agendado ou campanha ativa                                                                                             |

`POST /automation/connections` com `platform: WHATSAPP_ZAPI` responde **400**: o caminho genérico pularia termo,
declaração e limites.

Exemplo de conexão:

```json
POST /zapi/connections
{ "label": "Ofertas Tech", "groupId": "120363019502650977-group",
  "botIsAdmin": true, "adminOnlyMessages": true }
```

Quando o grupo não atende (422):

```json
{
  "message": "Este grupo não atende às condições para divulgar",
  "problems": [
    {
      "code": "GROUP_NOT_ADMIN_ONLY",
      "message": "Qualquer membro pode enviar mensagens neste grupo. Nas configurações do grupo, deixe que apenas administradores enviem"
    }
  ]
}
```

Códigos: `GROUP_NOT_FOUND`, `BOT_NOT_ADMIN`, `GROUP_NOT_ADMIN_ONLY`. A data da conferência fica em
`credential.adminDeclaredAt` (nome mantido para não migrar credenciais guardadas) e **sem ela o publisher recusa a
credencial** (`parseZapiCredential`).

## Sessão WhatsApp (Baileys)

- **Uma sessão por usuário**, no processo do backend (`infrastructure/baileys-session.manager.ts`). O QR Code sai do
  Baileys e vai ao navegador como data URL; nada de chave de provedor.
- **Estado de autenticação cifrado no Redis**, chave `wa:auth:{userId}`, como um blob JSON cifrado (credenciais e
  chaves Signal) em `infrastructure/baileys-auth-state.ts`. Sem cifra, quem lê o Redis lê a sessão do WhatsApp.
- **Uma réplica do backend.** A sessão vive na memória do processo que a abriu: com duas réplicas, o pareamento e o envio
  podem cair em processos diferentes. `shortcut: sessões em memória de uma réplica, fixar o usuário a uma ou usar lock
  distribuído, ao escalar o backend`.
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
| 2b  | Texto repetido: o mesmo texto não vai 2x ao mesmo grupo em 24 h | 24 h                  | `ZAPI_DUPLICATE_WINDOW_HOURS` (1 a 168)           | falha, sem retry, sem gastar cota; varie o texto              |
| 2c  | Texto espalhado: o mesmo texto não vai a mais de 3 grupos do mesmo número em 60 min | 3 grupos / 60 min | `ZAPI_SPREAD_MAX_GROUPS` (1 a 20), `ZAPI_SPREAD_WINDOW_MINUTES` (5 a 1440) | adiado com retry até a janela liberar, sem gastar cota |
| 3   | Teto diário do plano (soma de todas as conexões do usuário) | `Plan.maxZapiSendsPerDay` | seed/plano                                        | falha, sem retry                                              |
| 4   | Aquecimento: número novo na nossa base                    | 10/dia nos 3 primeiros dias | `DEFAULT_SEND_POLICY`                             | falha, sem retry                                              |
| 5   | Teto por hora por conexão                                 | 10                          | `ZAPI_HOURLY_CAP`                                 | falha, sem retry                                              |
| 6   | Intervalo mínimo por conexão + variação aleatória         | 90 s + 0 a 60 s             | `ZAPI_MIN_GAP_SECONDS`, `ZAPI_GAP_JITTER_SECONDS` | espera até `ZAPI_MAX_WAIT_SECONDS` (30 s); acima disso, retry |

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
- "Falha, sem retry" porque repetir em segundos não resolve; o dono vê o motivo no post.
- O contador do dia usa o **dia de Brasília**, não o do servidor.
- Valores de plano (`maxZapiSendsPerDay`: FREE 0, Iniciante 0, Profissional 60, Agência 150, Enterprise 300) são
  **provisórios**; quem define é o dono. Plano com `0` não usa o recurso (403).
- Variar o texto entre grupos agora é **imposto** pela regra de texto repetido (2b e 2c); além do mínimo, a tela orienta o
  cliente a variar a mensagem.

## Arquitetura (DDD em camadas)

```
modules/zapi/
├─ domain/            regras puras, sem Nest/Prisma/HTTP (testáveis só com jest)
│  ├─ zapi.types.ts           linguagem do domínio (canal = sessão do usuário, credencial, resultado)
│  ├─ zapi-credential.ts      formatos válidos e parse da credencial
│  ├─ group-eligibility.ts    REGRA: bot admin + só admin fala (lidos no WhatsApp)
│  ├─ send-policy.ts          REGRAS: silêncio, aquecimento, jitter, política padrão
│  └─ zapi.ports.ts           portas: ZapiGateway, SendThrottle, ZapiConnectionRepository, ZapiConsentRepository
├─ application/       casos de uso (orquestram portas; sem HTTP nem banco)
│  ├─ zapi-access.service.ts       termo + plano + teto > 0; consent; limites
│  ├─ zapi-connection.service.ts   parear, conectar, listar, verificar, remover
│  ├─ zapi-send.service.ts         a pipeline de publicação (ordem da tabela acima)
│  └─ zapi-messages.ts             textos ao usuário (fixos, nunca corpo de terceiro)
├─ infrastructure/    adaptadores das portas
│  ├─ baileys.gateway.ts           ZapiGateway com Baileys (QR, envio, download de imagem)
│  ├─ baileys-session.manager.ts   uma sessão por usuário, em memória do processo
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
| Mudar o que conta como grupo elegível                                     | `domain/group-eligibility.ts` (`findGroupProblems`); a leitura dos grupos está em `infrastructure/baileys-groups.ts`                    |
| Trocar o Baileys por outro cliente                                        | nova classe que estende `ZapiGateway` e trocar o `useClass`; a sessão e o auth state ficam em `infrastructure/`                                                      |
| Mudar horário, aquecimento ou limites padrão                              | `domain/send-policy.ts` (`DEFAULT_SEND_POLICY`) ou as env `ZAPI_*`                                                                                                   |
| Trocar a ordem ou acrescentar um passo antes de enviar                    | `application/zapi-send.service.ts`                                                                                                                                   |
| Trocar Redis por outro mecanismo de limite                                | nova classe que estende `SendThrottle`; trocar o `useClass`                                                                                                          |
| Guardar conexões em outra tabela                                          | nova classe que estende `ZapiConnectionRepository`                                                                                                                   |
| Mudar uma mensagem de erro                                                | `application/zapi-messages.ts`                                                                                                                                       |
| Novo campo na conexão                                                     | `domain/zapi.types.ts` + `zapi-credential.ts` (os testes apontam o resto)                                                                                            |

## Dados e segurança

- Credencial (`groupId`, `adminDeclaredAt`, `botPhone`) vai em `SocialConnection.credential`, **cifrada**
  (`CredentialCryptoService`, AES-256-GCM), e nunca é devolvida por rota nenhuma.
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

- **Tela**: `/bots/whatsapp` (link na tela de Bots), em `packages/frontend/src/components/zapi/`: termo de risco, QR Code,
  grupos do número (com o veredito de cada um), grupos conectados (verificar / remover) e limites. Só em
  português por enquanto (sem chaves de i18n). Testada com Jest (API simulada).
- **Catálogo comercial:** os planos Start/Plus/Pro/Master (1/3/5/10 grupos) do dono ainda **não** estão no seed nem na
  Stripe; exige novo tier e novos prices (ver `docs/PAYMENTS.md`). Hoje os grupos seguem `maxSocialConnections`.
- **Agendar "ao longo do dia":** o espaçamento é imposto no envio (intervalo + tetos). Distribuir um lote em horários
  automaticamente (o "melhor horário") é outra etapa.
- **Monitor de grupos:** fora do escopo desta tela. O monitor de ofertas lê os grupos escolhidos pela mesma sessão do Baileys (ver `docs/MIGRACAO_MONITOR.md`); nada do Omni resta no backend.
- **Verificação no momento:** admin e só-admin-fala são conferidos ao conectar e ao reverificar. Se alguém mudar o
  grupo depois, o sistema só percebe na próxima verificação; o envio em si não reconfere.
- **Risco de banimento:** WhatsApp Web não é API oficial; o número pode ser banido a qualquer momento.
- **Uma réplica:** ver seção "Sessão WhatsApp (Baileys)".

## Verificação

```bash
cd packages/backend
node ../../node_modules/jest/bin/jest.js zapi --maxWorkers=1   # domínio, aplicação, gateway Baileys, auth no Redis, guarda Redis
node node_modules/.bin/tsc --noEmit -p tsconfig.json
cd ../frontend && node_modules/.bin/jest --testPathPatterns=components/zapi
```

Os testes automatizados usam Baileys, `fetch` e Redis simulados: **não** provam o comportamento real do WhatsApp. A prova
é um teste manual com um número real: parear por QR Code, conectar um grupo de teste e enviar uma mensagem.
