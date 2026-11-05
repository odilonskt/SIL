## Context

`modules/support` hoje cria e lista chamados do usuário e deixa ADMIN/SUPPORT listar e atualizar. #110 e #140 já
planejam conversa, responsável, prioridade, SLA e UI da fila. O que falta decidir é como o SUPPORT lê dados do
cliente sem virar um ADMIN reduzido e como o e-mail de resposta se encaixa na camada única (#164).

## Decisions

1. **Reusar #110/#140 para fila e conversa.** Nomes: `SupportTicketMessage` (`isInternal`), `assigneeId`,
   `priority`. Esta change só acrescenta `closedAt` se a #110 não o trouxer (uma migration, coordenada).
2. **Contexto do cliente é um endpoint de leitura próprio com DTO de saída explícito** (lista de campos
   permitidos, nunca o objeto do Prisma). Alternativa descartada: reaproveitar a visão de usuário do ADMIN (#111)
   e filtrar campos; descartada porque um campo novo vazaria por padrão. O DTO whitelist falha fechado.
3. **Sem consultas ad hoc**: plano/assinatura via `PlanAccessService`; canais e erros de publicação via serviços dos
   módulos donos (`social-connections`, `automation`). Erros de publicação (`SalesPostTarget.errorMessage`) são
   truncados e passam por saneamento (sem URL com token) antes de sair.
4. **Não há helper de máscara de IP no backend** (busca no `src` sem resultado): criar um em `shared/` com teste
   (IPv4 oculta o último octeto; IPv6 oculta os últimos 80 bits).
5. **E-mail desacoplado da gravação**: gravar a mensagem primeiro, depois enfileirar; falha do enfileiramento
   marca a mensagem com estado de envio e não desfaz nada (consistente com #90). Cota por chamado em env (Zod).
6. **SUPPORT sem valores financeiros**: nenhum campo de `Payment.amount`, `Plan.price` ou receita no DTO; o
   plano aparece só por nome e limites de uso.
7. **Recibo bloqueado por decisão**: não implementar até a decisão fiscal e a confirmação do dono; depende da
   change `add-admin-operations-panel` (branch `docs/admin-operations-panel-spec`).

## Risks / Trade-offs

- PII em tela de suporte: mitigada por whitelist, máscara, auditoria de leitura e revisão de segurança.
- Migration compartilhada com #110: risco de duas migrations conflitantes; a primeira a entrar define o schema.
- `Telegram`/`Discord` não são entidades de bot no schema; o painel mostra só o vínculo (sim/não).

## Migration Plan

Ordem: migration expand-only (agente `migrations`), backend (conversa, e-mail, contexto, auditoria), frontend,
qa, security, reviewer. Rollback: tabela e colunas novas são aditivas e podem ficar sem uso.

## Open Questions

1. Recibo interno agora ou esperar a decisão fiscal?
2. SLA e prioridade: valores padrão por plano (definido na #110)?
3. Anexos em chamados e retenção das mensagens e anexos?
4. Chamado por e-mail (inbound): depende da decisão #161.
5. Quem além do SUPPORT pode ver o contexto do serviço do cliente (ANALYST)?
