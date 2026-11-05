## Why

Hoje o papel SUPPORT atende por um único cartão por chamado: `SupportTicket` tem `subject`, `message`, `status`,
um `adminReply` e `respondedAt`, sem conversa, responsável, prioridade ou nota interna
(`packages/backend/prisma/schema.prisma:428`). O atendente também não enxerga o serviço do cliente (plano,
assinatura, canais com falha, bot vinculado, erros de publicação) e precisa pedir isso ao ADMIN. Esta change
define o painel de suporte completo e fecha as regras de privacidade: o que o SUPPORT lê, o que nunca lê, o que
vai por e-mail e o que fica auditado.

## What Changes

Esta change **referencia** (não duplica) o trabalho já aberto:

- Fila e conversa: backend #110 (`SupportTicketMessage`, `assigneeId`, `priority`, SLA, nota interna, respostas
  prontas) e frontend #140 (fila, detalhe, notas internas). Esta change usa os nomes dessas issues e acrescenta as
  regras de e-mail, contexto do cliente e auditoria abaixo.
- E-mails do suporte (confirmação, resposta, status, aviso à equipe): #169.
- Visão do usuário e trilha de auditoria para ADMIN: #111; saúde das integrações do negócio: #109/#139.
- Recibos e histórico de cobrança do usuário: #104.

O que esta change acrescenta:

1. **Resposta por e-mail** (capability `support-desk`): resposta pública do SUPPORT vira `SupportTicketMessage`
   pública e e-mail ao dono do chamado pela camada única (#164), templates em 7 idiomas (#165), categoria
   transacional (#166). Nota interna nunca sai por e-mail. Cota de respostas por e-mail por chamado; sem envio em
   massa. Falha de e-mail não perde a resposta gravada.
2. **Contexto do cliente** somente leitura, no detalhe do chamado: plano e status da assinatura (`Subscription`,
   `Plan`), canais (`SocialConnection`) com falha recente de publicação (`SalesPostTarget.errorMessage`), vínculo
   de Telegram e Discord (`User.telegramChatId`, `User.discordUserId`, só "vinculado" sim/não), últimos erros de
   publicação e IP mascarado (`UserIpSession`). Nunca expõe `credential`, token, segredo, corpo de requisição nem
   valores financeiros (preço, `Payment.amount`, MRR); isso fica com ADMIN.
3. **Auditoria**: toda leitura de dados de cliente (contexto) e toda ação do suporte gera `AuditLog`
   (`userId` do atendente, `entity`, `entityId`, IP); sem PII nos logs de aplicação.
4. **Chamado de outro usuário responde 404**; o cliente só lê as mensagens públicas.
5. **Receber chamado por e-mail**: só depois da decisão #161 (provedor com inbound parse). Até lá os canais são o
   formulário e o painel; nenhum workaround (nada de IMAP em caixa pessoal nem leitura de caixa de entrada).
6. **Emitir nota**: a emissão fiscal (NF-e/NFS-e) está **bloqueada** pela decisão fiscal (não há emissor nem
   definição fiscal). Condicionado a confirmação do dono: recibo/comprovante **interno** de um `Payment`, rotulado
   "sem valor fiscal", gerado e reenviado por e-mail pelo ADMIN; o SUPPORT só **pede** o reenvio. Depende da change
   `add-admin-operations-panel` (spec no branch `docs/admin-operations-panel-spec`, ainda não mergeada) e se
   alinha à #104. Entra como grupo final e bloqueado das tasks.

**Fora de escopo:** emissão de NF-e/NFS-e; recebimento de chamado por e-mail (#161); anexos e retenção (pergunta
aberta); chat em tempo real; helpdesk externo; qualquer ação de SUPPORT que altere assinatura, pagamento ou
credencial; envio em massa ou marketing pelo painel.

## Capabilities

### New Capabilities
- `support-desk`: regras do painel de suporte: papéis, ownership, conversa pública/interna, resposta por e-mail,
  contexto do cliente somente leitura, auditoria e recibo condicionado.

### Modified Capabilities
Nenhuma (não há spec de suporte em `openspec/specs/`).

## Impact

- Backend `packages/backend/src/modules/support/` (serviço, controller, DTOs), leitura de `subscription`,
  `social-connections`, `automation` (erros de publicação) por serviços dos módulos donos (sem consultas ad hoc de
  `Subscription`/`Plan`; usar `PlanAccessService`), `audit` existente via `AuditLog`.
- Prisma: migration NOVA expand-only (tabela `SupportTicketMessage`, colunas `assigneeId`, `priority`, `closedAt`
  em `SupportTicket`; coordenar com #110 para uma só migration), revisada pelo agente `migrations`. Nenhuma
  migration existente editada.
- Env: cota de e-mail por chamado declarada em `env.schema.ts` (Zod).
- Frontend: `app/admin/support/` e fila/detalhe da #140; painel de contexto; textos em `messages/*.json` (7 idiomas).
- Dependências: #164, #165, #166 (e-mail), #110, #140, #169, #62, #77, #90; `add-admin-operations-panel` para o
  recibo.
