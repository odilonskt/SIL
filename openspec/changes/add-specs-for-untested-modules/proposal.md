# Proposal

## Why

Seis módulos de `packages/backend/src/modules/` não têm nenhum `*.spec.ts` (contagem por módulo conferida: `users` 0, `social-connections` 0, `legal` 0, `notifications` 0, `support` 0, `health` 0; os demais têm de 1 a 4). Dois deles guardam as regras mais sensíveis do produto: `users` (o admin muda papel e ativação de contas e revoga sessões) e `social-connections` (guarda tokens de bot e webhooks de terceiros, cifrados). Qualquer refatoração ali hoje depende de revisão manual. Além disso, `shared/crypto/credential-crypto.service.ts`, que cifra essas credenciais, também não tem spec (só `timing-safe-equal` tem).

Ler o código para escrever estes requisitos revelou quatro problemas reais em `social-connections` (arquivo `social-connections.service.ts`), que a spec captura e a change corrige depois dos testes:

1. `createOrUpdate` devolve a linha inteira do banco, **incluindo o campo `credential`** (o texto cifrado), na resposta de `POST /social-connections`. A listagem usa `select` sem o campo; criar e atualizar não.
2. `delete` e a atualização dentro de `createOrUpdate` fazem `findFirst({ id, userId })` e depois escrevem por `id`. Isso contradiz o requisito já existente em `owned-resource-writes` ("escrita em recurso de um dono é escopada e atômica", que cita expressamente conexão social). O helper `shared/prisma/owned-write.ts` (`updateOwned`, `deleteOwned`) já resolve isso e é usado por `automation/social-connections.service.ts`.
3. `testDiscord` faz um `POST` do servidor para **qualquer** `webhookUrl` enviado pelo cliente: é SSRF (o servidor pode ser levado a chamar hosts internos). O cliente nunca deve decidir para onde o servidor faz requisições.
4. Quando o teste de conexão falha, a mensagem do erro da biblioteca de rede volta ao cliente dentro de `BadRequestException`, sem filtro.

## What Changes

- **Prioridade 1**, testes primeiro e depois as correções acima:
  - `users`: papéis (ADMIN e SUPPORT), proteção contra o admin alterar a própria conta, revogação de sessões ao mudar papel ou desativar, auditoria e campos que nunca saem na resposta.
  - `social-connections`: escopo por dono em todas as operações, credencial cifrada em repouso, nunca devolvida ao cliente, validação por provedor, teste de conexão sem confiar em host do cliente.
  - `shared/crypto/credential-crypto.service.ts`: ida e volta, IV aleatório, adulteração e chave ausente.
- **Prioridade 2**, só o essencial, sem corrigir nada além do que está dito:
  - `notifications` e `support`: tudo escopado por `userId`, rotas administrativas só para ADMIN/SUPPORT, notificação e e-mail ao responder chamado, filtro `status` inválido vira 400.
  - `legal`: versão dos termos pública, só admin dispara o aviso, versão incrementa e a auditoria é gravada, envio em lotes.
  - `health`: `/status` responde 200 `ok` ou 503 `degraded`, é público e fora dos dois throttlers, `unsubscribe` sem token é recusado.
- Fora de escopo: unificar `modules/social-connections` com `modules/automation/social-connections` (existem dois controllers para o mesmo recurso, `/social-connections` e `/automation/connections`, ambos usados pelo frontend; consolidar é decisão de arquitetura à parte), mudar o formato da credencial armazenada, `markAsRead` de `notifications` (também lê e depois escreve por `id`, mas é só o campo `readAt` do próprio usuário e o recurso não está na lista de `owned-resource-writes`), e qualquer mudança no frontend.

**Correções ao pedido original**:
- A lista de módulos sem spec está correta (seis, conferidos por contagem).
- O caminho `shared/crypto/credential-crypto.service.ts` é `packages/backend/src/modules/shared/crypto/`.
- `owned-resource-writes` **não** recebe delta: o requisito dela já cobre `social-connections` e basta. O que falta é o código cumpri-lo, e isso entra como tarefa. Reescrever o requisito só para acrescentar um cenário exigiria copiá-lo inteiro via `MODIFIED`, sem ganho.

## Capabilities

### New Capabilities
- `user-administration`: o que o admin pode e não pode fazer sobre contas de usuário.
- `social-connection-credentials`: guarda, escopo e uso de credenciais de canais de terceiros.
- `support-and-notifications`: chamados de suporte e notificações do usuário.
- `legal-terms-notice`: versão dos termos e aviso de atualização.
- `service-status`: health check público e inscrições de status.

### Modified Capabilities
(nenhuma; `owned-resource-writes` é cumprida, não alterada)

## Impact

- **Backend**: novos specs ao lado do código (`users.service.spec.ts`, `users.controller.spec.ts`, `social-connections.service.spec.ts`, `credential-crypto.service.spec.ts`, `notifications.service.spec.ts`, `support.service.spec.ts`, `legal.service.spec.ts`, `health.service.spec.ts`, `status-subscription.service.spec.ts`). Mudanças de produção (apenas depois dos testes, em `social-connections.service.ts` e no filtro `status` de `support.controller.ts`).
- **API**: `POST /social-connections` deixa de devolver `credential`; webhooks Discord fora de `discord.com`/`discordapp.com` passam a ser recusados com 400 (comportamento novo, ver design); `status` inválido em `GET /support/tickets/admin` responde 400 em vez de erro interno.
- **Banco / migrations / env**: nenhum.
