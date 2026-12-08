---
name: fluxo-canais
disable-model-invocation: true
description: Fluxo de canais e automações (WhatsApp/Baileys, Telegram, Discord, monitor de ofertas, filas, campanhas, publicação agendada). Chama tech-lead, spec-writer, canais/filas/automacoes, security, qa, reviewer. Use com /fluxo-canais <tarefa ou issue>.
---

Roteador = sessão principal; regras de cap e veredito em `agent-flow`. Leia `docs/WHATSAPP_LIMITES.md` e a regra `BR-` do fluxo antes de especificar.

**Docs.** Antes de implementar, o agente da etapa lê a doc oficial na versão do projeto: skills canais-whatsapp, bullmq-docs, webhooks-docs (ou `pesquisa-web` se não cobrirem). Lib nova ou atualizada: `dependencias` antes de instalar (veredito `BLOCKED` para tudo).

1. `tech-lead`: sempre (canal não oficial carrega risco de banimento e LGPD). Opt-in, termo de risco e limite por usuário entram como critério.
2. `spec-writer` com esses critérios.
3. Implementação: `canais` (WhatsApp, Telegram, Discord, monitor, anti-ban), `filas` (BullMQ), `automacoes` (compositor, campanha, agendamento). Schema novo: `migrations` antes.
4. `security` obrigatório: sessão por usuário, segredo em repouso, SSRF no monitor, ownership.
5. `qa` com Redis e Postgres reais; teste que o limite de envio e o opt-in bloqueiam de verdade.
6. `reviewer`; depois `pr-writer`.

Nunca: envio em massa sem consentimento, burla de limite ou captcha, apagar o caminho da API oficial do WhatsApp (só acrescentar).
Cap: 2 rodadas dev-QA. Nada de commit, push ou deploy.
