## 1. Auditoria (agente: main session, sem subagente dev — nenhuma lacuna de código encontrada)

- [x] 1.1 Ler o corpo completo da issue `#194` e suas dependências (`#72`, `#81`, `#125`, `#174`, `#184`, `#99`) via
  `gh issue view <n>`.
- [x] 1.2 Ler `render-template.ts`, `template-facts.ts`, `content-templates.service.ts`,
  `channel-signature.service.ts`, `content-preview.service.ts`, `channel-char-limits.ts`, os DTOs de `content/dto/`
  e os controllers, confrontando cada um com os 6 critérios de aceite da issue.
- [x] 1.3 Conferir `schema.prisma` (modelo `ChannelSignature`, colunas `Plan.maxContentTemplates`/
  `maxChannelSignatures`) e as migrations correspondentes já aplicadas.
- [x] 1.4 Conferir `PlanAccessService.assertCanCreateTemplate`/`.assertCanCreateChannelSignature`.
- [x] 1.5 Conferir o estado do escape por canal (issue `#72`): Telegram já escapa (`telegram.publisher.ts`); Discord
  ainda não enviava `allowed_mentions` em `develop` no momento da auditoria — confirmado como gap real, mas já em
  correção numa sessão paralela (`wt-automation-dispatch-hardening`, branch `fix/automation-dispatch-reliability`,
  commit `27fef07`, ainda não publicado). Não duplicado aqui.
- [x] 1.6 Rodar os testes existentes para confirmar que nada está quebrado (ver proposal.md "Conclusão" para os
  comandos e contagens). Verificar com
  `yarn --cwd packages/backend test --testPathPattern="content|channel-signature|render-template|template-facts"` e
  `yarn --cwd packages/backend test --testPathPattern="campaigns.service|plan-access"`.
- [x] 1.7 Comentar na issue `#194` com o resultado da auditoria, linkando esta spec, e deixar registrado o que
  permanece bloqueado (nada bloqueia os 6 critérios da própria issue; `#125`/`#184`/`#174`/`#99` são consumidores
  futuros desta capability, não bloqueios dela).

## 2. Implementação

Nenhuma. Todos os critérios de aceite da issue `#194` já estão implementados e testados em `develop` (ver
proposal.md). Nenhum código de produção foi alterado por esta change.
