Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção, depois `security-review`.

## 1. Cliente Redis compartilhado (backend)

Coordenação: `harden-two-factor` já planeja `shared/redis` com `AttemptLimiterService` (`isBlocked`, `registerFailure`, `reset`, `claimOnce`) e `harden-public-endpoint-abuse` planeja `RedisService.claimOnce`. Se um deles existir, **reutilizá-lo** em vez de criar outro módulo no mesmo caminho: `claimOnce` serve ao `update_id`, e `isBlocked`/`registerFailure`/`reset` aos contadores (nesse caso o bloqueio dura a janela fixa de 15 min do contador, sem a chave de 1 h separada; ajustar os cenários de bloqueio de 1 h para essa janela).

- [ ] 1.1 Se `packages/backend/src/modules/shared/redis/` ainda não existir (a change `harden-api-keys-and-pii-retention` pode tê-lo criado antes), escrever `redis.service.spec.ts`: o serviço cria um único cliente `ioredis` a partir de `REDIS_URL` e o encerra em `onModuleDestroy`. Verificar com `yarn --cwd packages/backend test --testPathPattern=redis.service` falhando por o arquivo não existir
- [ ] 1.2 Criar `RedisModule` global e `RedisService` (propriedade `client`, `lazyConnect` e `maxRetriesPerRequest` baixo para falhar rápido, igual ao `health.service.ts`), sem variável nova. Verificar com `yarn --cwd packages/backend test --testPathPattern=redis.service && yarn --cwd packages/backend type-check`

## 2. Vínculo do Telegram preso ao solicitante (backend)

- [ ] 2.1 Criar `telegram-bot.service.spec.ts` (hoje não existe) com um Redis falso em memória (`incr`, `expire`, `set NX EX`, `get`, `del`) e Prisma mockado, cobrindo os cenários de `telegram-account-linking`: código ligado ao solicitante, outro `telegramId` recusado, código do painel sem ligação, formato `^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$`, um pendente por `telegramId`, 5 erros e bloqueio de 1 h, acerto zera contador, limites de 3 pedidos por `telegramId` e por e-mail, resposta idêntica para e-mail inexistente/inativo/existente, Redis fora nega, regras preservadas. Verificar com `yarn --cwd packages/backend test --testPathPattern=telegram-bot.service` e **confirmar que os testes de ataque FALHAM** contra o código atual (registrar quais falharam no PR)
- [ ] 2.2 Em `prisma/schema.prisma`, adicionar `telegramId String?` e `@@index([telegramId])` em `TelegramLinkCode`; criar a migration aditiva que também executa `DELETE FROM "TelegramLinkCode" WHERE "usedAt" IS NULL`. Verificar com `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend prisma migrate deploy` (nunca `migrate reset`) e `yarn --cwd packages/backend type-check`
- [ ] 2.3 Em `telegram-bot.service.ts`: `storeLinkCode` grava `telegramId` e apaga os códigos pendentes do mesmo `telegramId` na mesma transação; `handleVincular` gera 8 caracteres com `randomInt` sobre o alfabeto do design, aplica os limites por `telegramId` e por SHA-256 do e-mail antes de qualquer consulta ao usuário, e mantém a resposta genérica; `confirmCode` consulta `where: { codeHash, OR: [{ telegramId: null }, { telegramId: userTelegramId }] }`, confere bloqueio antes do banco, conta erros (`INCR` + `EXPIRE`) e bloqueia no 5º; Redis com erro nega. Importar `RedisModule` em `telegram-bot.module.ts`. Atualizar `HELP_TEXT`, a resposta de `/vincular` e o HTML de `mail.service.ts` (`sendTelegramLinkCodeEmail`) de "123456" para o novo formato. Verificar com `yarn --cwd packages/backend test --testPathPattern=telegram-bot.service` com todos os testes passando
- [ ] 2.4 Rodar `security-review` sobre o diff do grupo 2 (foco: nenhuma chave Redis nem log com e-mail ou código em texto puro; nenhum caminho que confirme sem passar pelo bloqueio). Verificar com o relatório do `security-review` sem achado de severidade média ou alta em aberto

## 3. Replay de webhook (backend)

- [ ] 3.1 Em `discord-signature.verifier.spec.ts`, trocar `timestamp = '1234567890'` pelo instante atual (`String(Math.floor(Date.now() / 1000))`) nos testes que esperam `true` e acrescentar os cenários de `bot-webhook-replay-protection` (10 min no passado, 10 min no futuro, não numérico). Verificar com `yarn --cwd packages/backend test --testPathPattern=discord-signature` e **confirmar que os novos cenários de replay FALHAM** antes da correção
- [ ] 3.2 Em `telegram-bot.service.spec.ts`, acrescentar os cenários de `update_id` repetido, updates distintos e Redis fora. Verificar com `yarn --cwd packages/backend test --testPathPattern=telegram-bot.service` e **confirmar que o de reentrega FALHA** antes da correção
- [ ] 3.3 Em `discord-signature.verifier.ts`, rejeitar timestamp que não seja inteiro ou que difira mais de 300 s do `Date.now()` (nos dois sentidos), antes de verificar a assinatura. Em `handleUpdate`, descartar update cujo `SET tg:update:<update_id> 1 NX EX 86400` não grava; erro do Redis processa e loga. Verificar com `yarn --cwd packages/backend test --testPathPattern="discord-signature|telegram-bot.service"` passando
- [ ] 3.4 Rodar `security-review` sobre o diff do grupo 3. Verificar com o relatório sem achado de severidade média ou alta em aberto

## 4. Fechamento (backend)

- [ ] 4.1 Rodar a suíte inteira, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 4.2 Conferir que o `@SkipThrottle({ default: true, 'api-key': true })` do webhook do Telegram continua como está e que o texto de ajuda do bot não cita mais "123456". Verificar com `grep -rn "123456" packages/backend/src/modules/telegram-bot packages/backend/src/modules/shared/mail` sem resultado

## Workflow follow-up

`qa` repete os cenários de `telegram-account-linking` contra um bot de teste (um `telegramId` pede, outro tenta confirmar, 6 erros seguidos, 4 `/vincular` para o mesmo e-mail); `devops` confirma que a migration roda com `prisma migrate deploy` em produção e que o `REDIS_URL` com senha (change `harden-compose-network-exposure`) funciona com o novo cliente; arquivar a change só depois da revisão (`openspec archive`).
