## 1. Docs e regra (sessão principal)

- [ ] 1.1 `docs/WHATSAPP_LIMITES.md`: a tabela da D1 (`design.md`), com fontes e "verificado em 2026-11-09", o que é
  o modo assistido e o aviso de que "enviado" num destino assistido é declaração do usuário. Linkar em `docs/README.md`.
- [ ] 1.2 `packages/backend/CLAUDE.md`, seção Automation: uma linha com a regra "nenhuma automação não oficial do
  WhatsApp (whatsapp-web.js, Baileys, venom, WPPConnect, WAHA, Whapi)", apontando para a página.
  Verificar: `grep -rniE "whatsapp-web|baileys|venom-bot|wppconnect|waha|whapi" packages/*/package.json` vazio.

## 2. Schema (agente: backend; revisão: migrations)

- [ ] 2.1 `schema.prisma`: `SocialPlatform` + `WHATSAPP_ASSISTED`, `SalesPostStatus` + `ASSISTED`. Migration com dois
  `ALTER TYPE ... ADD VALUE`, sem usar os valores no mesmo arquivo.
  Verificar: `yarn --cwd packages/backend prisma validate` e `prisma:generate`; `type-check` aponta os `Record`
  exaustivos que faltam.

## 3. Testes vermelhos (agente: backend)

- [ ] 3.1 `sales-post-transitions.spec.ts`: `SCHEDULED → ASSISTED` e `ASSISTED → SENT` permitidas; `ASSISTED → DRAFT`
  e `SENT → ASSISTED` proibidas.
- [ ] 3.2 `whatsapp-assisted.publisher.spec.ts`: devolve `{ success: true, assisted: true }` sem chamar o `fetch` (mock
  que falha se chamado).
- [ ] 3.3 `sales-posts.service.spec.ts` (`dispatch`): destino assistido fica `ASSISTED`; post só assistido fica
  `ASSISTED`; post misto (Telegram ok + assistido) fica `ASSISTED`; sem destino assistido o comportamento de hoje não
  muda.
- [ ] 3.4 `confirmAssistedSent`: fecha destino e post (`SENT`); post de outro usuário → 404 sem update; destino já
  `SENT` → 409; agregação com um destino `FAILED` → post `FAILED`.
- [ ] 3.5 `waMeUrl`: emoji, `\n` → `%0A`, `&` → `%26`; usa `target.message ?? salesPost.message`.
- [ ] 3.6 Conexão: `WHATSAPP_ASSISTED` aceita credencial vazia; as outras plataformas continuam exigindo.
  Verificar: `yarn --cwd packages/backend jest --maxWorkers=2 automation` falha só nos casos novos.

## 4. Implementação (agente: backend)

- [ ] 4.1 `SocialPublishResult.assisted?: true`; `publishers/whatsapp-assisted.publisher.ts`; registry e
  `CHANNEL_CHAR_LIMITS` (4096).
- [ ] 4.2 `sales-post-transitions.ts`: transições da D3.
- [ ] 4.3 `dispatch`: `success && assisted` → destino `ASSISTED`; agregação da D3.
- [ ] 4.4 `confirmAssistedSent` no service (compare-and-set da D3) e
  `POST /automation/posts/:id/targets/:targetId/confirm-sent` no controller; `findOne` traz `assisted: { text,
  waMeUrl }` nos destinos `ASSISTED`.
- [ ] 4.5 DTO de conexão: credencial opcional só para `WHATSAPP_ASSISTED` (grava `{}` criptografado).
  Verificar: `jest --maxWorkers=2 automation` verde, `type-check`, `lint:check`.

## 5. Fechamento

- [ ] 5.1 Suíte completa do backend (`--maxWorkers=2`) e `openspec validate whatsapp-modo-assistido --strict`.
- [ ] 5.2 Abrir a issue `[frontend]` do modo assistido (criar conexão, "Abrir no WhatsApp", "Copiar", "Já enviei",
  rótulos de `ASSISTED` e `WHATSAPP_ASSISTED`).
- [ ] 5.3 PR para `develop` com `Refs #176`, a migration e o que não foi testado (WhatsApp real no celular).
