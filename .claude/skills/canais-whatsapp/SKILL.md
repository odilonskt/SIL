---
name: canais-whatsapp
description: Mapa e regras para mexer em canais de publicação e monitoramento do SIL - WhatsApp por Baileys (módulo zapi), monitor de ofertas, Telegram, Discord e a API oficial do WhatsApp. Use ao tocar em zapi, offer-monitor, telegram-bot, discord-bot, publishers, bot-templates ou nos limites anti-banimento.
---

Leia só a seção do doc que a tarefa pede (`grep -n '^## '` e `Read` com offset). Não abra o doc inteiro.

## Onde está o código (`packages/backend/src/modules/`)
- `zapi/`: WhatsApp em grupos por QR via **Baileys**. Nome interno `zapi` mantido (rotas `/zapi`, enum
  `WHATSAPP_ZAPI`, colunas `zapi`). Portas em `domain/zapi.ports.ts`; adaptadores em `infrastructure/`:
  `baileys.gateway.ts`, `baileys-session.manager.ts` (uma sessão por usuário), `baileys-auth-state.ts` (cifrada no
  Redis), `baileys-groups.ts` (lista grupos e lê admin / só-admin), `redis-send-throttle.ts` (limites anti-ban),
  `zapi-policy.provider.ts`. Elegibilidade do grupo: `domain/group-eligibility.ts`.
- `offer-monitor/`: lê mensagens de grupos pela sessão do Baileys (`infrastructure/baileys-group-message.source.ts`).
- `automation/publishers/`: publishers por canal, incluindo `whatsapp.publisher.ts` (**API oficial**).
- `telegram-bot/`, `discord-bot/`, `bot-templates/`.

## Docs (por seção)
`docs/ZAPI_WHATSAPP_GRUPOS.md` (fluxo, limites, histórico), `docs/WHATSAPP_LIMITES.md`, `docs/LGPD_MONITOR.md`,
`docs/BOT_TEMPLATES.md`, `docs/business-rules/OFFER_MONITOR.md`. Cloud API, Telegram e Discord: skill `whatsapp-disparo`
(só a seção do canal).

## Regras que não mudam
- **API oficial do WhatsApp fica intocada**: só se acrescentam caminhos (assistido, Baileys); nunca excluir o oficial.
- Caminhos não oficiais exigem opt-in por usuário com termo de risco, o risco declarado, número do próprio usuário e
  limites anti-banimento que o cliente **não** desliga. Nada de envio em massa não solicitado nem contornar limite.
- Grupo só conecta se o bot é admin e o grupo é só-admin, **lidos do WhatsApp** antes de conectar e ao reverificar.
- O monitor lê listagens; página de produto só na prévia de link colado e em domínios de loja permitidos (BR-MON-006).
- Chaves e credenciais por usuário, cifradas em repouso; nunca logar token, chave ou telefone completo.
- Trocar o adaptador não muda domínio: mexa nas portas (`ZapiGateway`, `SendThrottle`) só com motivo de domínio.
- Não prometa que o número não será banido, em código ou texto de tela.

## Ao terminar
`yarn --cwd packages/backend type-check` e o spec mais próximo (`*.spec.ts` ao lado do arquivo), com a skill
`teste-leve`. Canal é nível **profundo**: peça `security` e `qa` ao roteador.
