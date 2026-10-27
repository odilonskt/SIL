# Tasks

Todos os grupos são do agente `backend`. Specs ao lado do código (`*.spec.ts`), com `PrismaService` e dependências falsas (ver `owned-write.spec.ts` e `auth.service.spec.ts` como padrão). Nenhum teste faz rede real: `fetch` é espiado.

## 1. Prioridade 1: caracterização (testes que já devem passar)

- [ ] 1.1 `credential-crypto.service.spec.ts` em `modules/shared/crypto/`: ida e volta, IV aleatório, adulteração, formato malformado, chave ausente. Verificar com `yarn --cwd packages/backend test credential-crypto`
- [ ] 1.2 `users.service.spec.ts`: `select` restrito, paginação e busca, auto-alteração (403), alvo inexistente (404), revogação de sessões ao mudar papel ou desativar, auditorias `USER_ROLE_CHANGED`/`USER_ACTIVATED`/`USER_DEACTIVATED`, reativação sem revogar. Verificar com `yarn --cwd packages/backend test users.service`
- [ ] 1.3 `users.controller.spec.ts`: metadados de papel (`ROLES_KEY`) e uso de `RolesGuard`; DTOs com `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` rejeitando campo extra, papel inválido e `limit` fora de 1 a 50. Verificar com `yarn --cwd packages/backend test users.controller`
- [ ] 1.4 `social-connections.service.spec.ts`, comportamentos que já valem: escopo por `userId` na listagem e na descriptografia, provedor desconhecido, credencial incompleta, cifra no valor gravado, listagem sem `credential`, teste de conexão que falha não grava, auditorias de criação, atualização e revogação, remoção de recurso de outro dono responde 404. Verificar com `yarn --cwd packages/backend test social-connections.service`

## 2. Prioridade 1: testes que falham hoje e a correção (os quatro achados)

- [ ] 2.1 Escrever os quatro testes vermelhos em `social-connections.service.spec.ts`: resposta de `createOrUpdate` sem `credential`; `delete` e atualização via `deleteMany`/`updateMany` sobre `{ id, userId }` com `count = 1`; webhook de host não permitido sem chamar `fetch`; erro de rede sem o segredo. Verificar com `yarn --cwd packages/backend test social-connections.service` (os quatro falham pelo motivo certo)
- [ ] 2.2 Corrigir `social-connections.service.ts`: `select` com os campos públicos em `create` e `update`; usar `updateOwned` e `deleteOwned` de `shared/prisma/owned-write.ts` (mensagem `Conexão não encontrada`); lista de hosts do Discord conforme `design.md`; mensagens fixas em `testConnection`. Sem tocar em `modules/automation/social-connections`. Verificar com `yarn --cwd packages/backend test social-connections.service && yarn --cwd packages/backend type-check`

## 3. Prioridade 2: só o essencial

- [ ] 3.1 `notifications.service.spec.ts`: escopo por `userId`, limite de 50, 404 em notificação de outro usuário, `markAllAsRead` só do dono. Verificar com `yarn --cwd packages/backend test notifications.service`
- [ ] 3.2 `support.service.spec.ts`: criação (auditoria, notificação, e-mail, resposta sem e-mail), listagem do dono, resposta ao chamado (notifica o dono, 404 sem efeitos), mais o metadado de papel das rotas `admin` e o teste vermelho do `status` inválido (400). Verificar com `yarn --cwd packages/backend test support`
- [ ] 3.3 Corrigir o filtro `status` de `support.controller.ts` com validação por enum (por exemplo `ParseEnumPipe` ou DTO de query). Verificar com `yarn --cwd packages/backend test support`
- [ ] 3.4 `legal.service.spec.ts`: versão estável na leitura, incremento e auditoria no aviso, envio em lotes por cursor, papel `ADMIN` e `@Public()` nas rotas. Verificar com `yarn --cwd packages/backend test legal`
- [ ] 3.5 `health.service.spec.ts` e `status-subscription.service.spec.ts`: relatório `ok`/`degraded` (Redis simulado por mock de `ioredis`), 200/503 no controller, `@Public()` e `@SkipThrottle` dos dois throttlers, `unsubscribe` sem token, papéis das rotas administrativas, aviso em lotes com auditoria. Verificar com `yarn --cwd packages/backend test health status-subscription`

## 4. Fechamento

- [ ] 4.1 Os seis módulos têm spec. Verificar com `for m in users social-connections legal notifications support health; do echo "$m $(find packages/backend/src/modules/$m -name '*.spec.ts' | wc -l)"; done` (todos maiores que 0)
- [ ] 4.2 Suíte completa, type-check e lint sem reescrever arquivos. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 4.3 Revisão de segurança das correções de `social-connections`. Verificar com a skill `security-review` sobre o diff da branch (sem achado aberto)

## Workflow follow-up

- `qa` valida pela API: `POST /social-connections` sem `credential` na resposta, 404 ao apagar conexão alheia, webhook de host não permitido responde 400, `GET /support/tickets/admin?status=banana` responde 400.
- Análise do `devops`: nenhuma variável de ambiente nova.
- Abrir issue separada para unificar `modules/social-connections` e `modules/automation/social-connections` (dois controllers para o mesmo recurso). Arquivar a change depois da revisão.
