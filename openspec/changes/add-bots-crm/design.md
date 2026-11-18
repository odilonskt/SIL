## Modelo de dados (migration nova; nunca editar migration existente)

`SocialConnection` ganha:

- `managedByAdmin Boolean @default(false)`: bot entregue pelo admin (credencial opaca para o usuário).
- `createdByAdminId String?`: quem cadastrou/atribuiu (sem `onDelete: Cascade`; `SetNull`).

Nova tabela `BotSlot` (vaga liberada pelo admin):

```
id, userId, platform SocialPlatform, label,
status BotSlotStatus  // OPEN | CLAIMED | REVOKED  (enum do banco: tabela de domínio não se aplica, é estado fechado)
createdByAdminId, connectionId? (único; preenchido ao conectar), createdAt, claimedAt?
@@index([userId, status])
```

`userId` da vaga é a única pessoa que pode ocupá-la. Uma vaga `OPEN` por (`userId`, `platform`) no máximo, para o admin
não empilhar vagas iguais por engano (índice único parcial na migration).

## Backend

Módulo novo `bots-crm` (DDD leve como `discord-bot`: `application`, `domain`, `interfaces`, `presentation`), reusando
`CredentialCryptoService`, `SocialConnectionsService` (criação com validação por plataforma) e `PlanAccessService`.
**Não** duplica a regra "credencial de Discord precisa ser webhook https": extrai-a do `SocialConnectionsService` para
uma função de domínio compartilhada.

Rotas do admin (`@Roles('ADMIN')` escrita; `ADMIN|SUPPORT|ANALYST` leitura), prefixo `admin/bots`:

| Método | Rota | Efeito |
|---|---|---|
| GET | `admin/bots` | lista paginada com filtros, sem credencial |
| POST | `admin/bots` | cria bot **atribuído** a `userId` (modo 1) |
| POST | `admin/bots/slots` | cria vaga (modo 2) |
| DELETE | `admin/bots/slots/:id` | revoga vaga `OPEN` |
| PATCH | `admin/bots/:id` | rótulo, `isActive`, reatribuir `userId` |
| PUT | `admin/bots/:id/credential` | troca a credencial (corpo nunca é ecoado) |
| DELETE | `admin/bots/:id` | revoga (409 se em uso, como `assertConnectionNotInUse`) |

Rotas do usuário (`PlanFeatureGuard` onde já existir, escopo `where: { userId }` sempre):

- `GET /automation/connections` passa a devolver `managedByAdmin` e as vagas `OPEN` do usuário (`GET /bots/slots`).
- `POST /bots/slots/:id/claim` cria a `SocialConnection` do usuário com a credencial dele e fecha a vaga **na mesma
  transação**; vaga de outro usuário ou já fechada → 404 (não revela existência).
- `PUT`/`DELETE /automation/connections/:id`: se `managedByAdmin`, `credential` no corpo → 403 e `DELETE` → 403. Só
  `label` e `isActive` seguem permitidos.

Regras de segurança:

- `userId` de destino só é aceito nas rotas `admin/*`, validado (existe, não desativado). Nas rotas do usuário o
  `userId` é sempre o do token.
- A resposta nunca contém `credential`; `select` explícito em toda consulta (constantes `*_SELECT`).
- Troca de credencial e reatribuição gravam `AuditLog` na **mesma transação** (falha na auditoria desfaz a ação), sem
  credencial nem rótulo no registro. Ações novas: `BOT_ASSIGNED`, `BOT_REASSIGNED`, `BOT_CREDENTIAL_ROTATED`,
  `BOT_SLOT_CREATED`, `BOT_SLOT_REVOKED`, `BOT_SLOT_CLAIMED`.
- Reatribuir um bot com envio agendado ou campanha ativa → 409 (o post sairia com a identidade do outro dono).
- Rate limit padrão global; `admin/bots` POST/PUT com limite próprio (declarar os dois nomes de throttler).
- Variáveis novas (limite de vagas abertas por usuário) em `config/env.schema.ts`.

## Frontend

- `/admin/bots`: a tabela atual ganha filtros, ações (pausar, reatribuir, trocar credencial, revogar) e dois diálogos:
  "Atribuir bot" e "Liberar vaga". Campo de credencial é `type="password"`, limpo ao fechar, sem `autocomplete`.
- `/bots` (hoje reaproveita `BotsAdminPage`, que chama rotas de admin e dá 403 para o usuário comum, ver tasks 2.1):
  vira a tela do usuário, com seus bots, selo "Entregue pelo admin", pausar/retomar, renomear, e vagas pendentes com "Conectar".
- Textos nos 7 idiomas (ar, en, es, ja, ko, pt, zh); estado vazio, carregando e erro reais; tokens de cor.

## Riscos

- **WhatsApp/Z-API não é API oficial.** O CLAUDE.md exige API oficial; a Z-API é decisão do dono (PR #564, com
  anti-ban). O CRM não amplia isso: a vaga de WhatsApp reaproveita o fluxo de #564 e mostra o aviso de risco dele.
- **Escalada**: um bug em `userId` do corpo vira o admin agindo por qualquer usuário, o que é intencional só em
  `admin/*`. Teste de contrato: `USER` mandando `userId` em rota de usuário é ignorado.
- **Credencial em log**: DTO com `credential` não pode ir para logs de requisição (`RequestLog.metadata`); teste.
