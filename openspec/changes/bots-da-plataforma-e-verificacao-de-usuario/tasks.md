# Tarefas

Cada grupo é um PR pequeno, na ordem. Todos com `Refs #N` (issue da mudança). Migration só no PR 1 e no PR 2, ambas aditivas.

## 1. Flag do plano e gate (backend) — `backend`
- [x] 1.1 `Plan.allowOwnBot Boolean @default(false)` + migration aditiva
- [x] 1.2 `PlanAccessService.assertCanUseOwnBot`; Telegram com `botToken` e Discord com `webhookUrl` próprios exigem a flag; legado segue
- [x] 1.3 Specs: plano sem/com flag, legado, migration não libera
- Verificar com: `yarn --cwd packages/backend test --testPathPatterns=plan-access|social-connections`

## 2. Telegram pelo bot da plataforma (backend) — `canais`
- [x] 2.1 `SocialConnection`: marca `viaPlatformBot` + índice único do chat; credencial só com o `chatId`, sem token
- [x] 2.2 `POST /telegram-bot/connect-code` (uso único, 15 min, amarrado ao usuário) e `/conectar CÓDIGO` com `getChatMember`
- [x] 2.3 `my_chat_member` revoga a conexão; publisher usa `TELEGRAM_BOT_TOKEN` quando `viaPlatformBot`
- Verificar com: `--testPathPatterns=telegram`

## 3. Discord pelo bot da plataforma (backend) — `canais`
- [ ] 3.1 Comando de conexão com código; checagem de permissão no servidor; publicação por REST com o token da plataforma
- Verificar com: `--testPathPatterns=discord`

## 4. Verificação de usuário (backend) — `canais`
- [ ] 4.1 Resolver o usuário em todo comando; resposta padrão para não vinculado; e-mail não verificado não vincula
- [ ] 4.2 `GET /bots/status` (vínculo + links públicos), com limite de taxa
- Verificar com: `--testPathPatterns=telegram-bot|discord-bot|bots`

## 5. Frontend — `frontend`
- [ ] 5.1 Links e passos em `/bots/telegram`, `/bots/discord` (WhatsApp não muda); formulário de token próprio só com a flag
- [ ] 5.2 Textos nos 7 idiomas
- Verificar com: `yarn --cwd packages/frontend test --testPathPatterns=bots|automations|i18n`

## 6. Texto sobre links de afiliado — `frontend`
- [ ] 6.1 Reescrever as chaves nos 7 idiomas; manter a nota da Awin
- Verificar com: teste de paridade de chaves

## 7. Docs — `main`
- [ ] 7.1 BR-CHAN-019 a 023 em `SOCIAL_CHANNELS.md` e no catálogo
