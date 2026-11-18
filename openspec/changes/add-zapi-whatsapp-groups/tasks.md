Rodar tudo com `nice`, 1 worker (notebook do dono). Jest: `node ../../node_modules/jest/bin/jest.js <padrão> --maxWorkers=1` em `packages/backend`.

## 1. Backend (feito)

- [x] 1.1 Schema: `WHATSAPP_ZAPI`, `Plan.maxZapiSendsPerDay`, `ZapiConsent`, migration `20261118120000_whatsapp_zapi`, seed. Verificar: `prisma generate` e `tsc --noEmit`
- [x] 1.2 Domínio puro: credencial, elegibilidade do grupo, política de envio, portas. Verificar: `jest zapi/domain`
- [x] 1.3 Infraestrutura: gateway HTTP, guarda Redis (Lua), repositórios Prisma, política por env. Verificar: `jest zapi/infrastructure`
- [x] 1.4 Aplicação e apresentação: acesso, conexão, envio, rotas `/zapi`, publisher, módulo. Verificar: `jest zapi/application`
- [x] 1.5 `/automation/connections` recusa `WHATSAPP_ZAPI`; `dispatch` passa `{userId, connectionId}`; `getZapiDailyLimit`. Verificar: `jest sales-posts.service social-connections.service plan-access.service`
- [x] 1.6 e2e de boot do `AppModule` (fiação das portas). Verificar: `test/app.e2e-spec.ts` (rota protegida 401)

## 2. Docs e termos (feito)

- [x] 2.1 `docs/ZAPI_WHATSAPP_GRUPOS.md`, `WHATSAPP_LIMITES.md`, `ENVIRONMENT_VARIABLES.md`, `.env.example`, BR-CHAN-016/017, `CLAUDE.md`
- [x] 2.2 Seção 13 de `/terms` (revisão de advogado pendente)

## 3. Pendente

- [ ] 3.1 Teste de ponta a ponta com instância Z-API real e grupo de teste (confirma `groups`, `qr-code/image` e `send-image`): rodar `prisma/scripts/zapi-smoke.ts` (ver docs/ZAPI_WHATSAPP_GRUPOS.md)
- [x] 3.2 Tela `/bots/whatsapp` com QR Code (`POST /zapi/instance/pairing`): aceite, QR, grupos, conexões, limites. Verificar: `jest components/zapi`. Falta abrir no navegador com uma instância real e i18n
- [ ] 3.3 Dono define `maxZapiSendsPerDay` por plano e o catálogo Start/Plus/Pro/Master (novo tier + Stripe)
- [ ] 3.4 Distribuição automática de lote ao longo do dia
- [ ] 3.5 `security-review` do diff e `qa` dos cenários; arquivar a change só depois (`openspec archive`)
