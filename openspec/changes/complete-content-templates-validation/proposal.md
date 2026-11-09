## Why

Issue `#194` ("templates: variáveis validadas, assinatura por canal e prévia antes de salvar") pede 6 critérios de
aceite. A change `validar-templates-de-conteudo` (já mergeada em `main`/`develop`, não arquivada) implementou a maior
parte desse escopo antes desta auditoria existir como tarefa separada. Esta change **não adiciona nem muda nenhum
requisito** — é só a auditoria, critério por critério, da issue `#194` contra o código hoje em `develop`
(`1890bb9`), com os comandos usados para confirmar cada um, para fechar o ciclo "issue = spec = PR" sem reimplementar
o que já existe.

## O que foi auditado (critério por critério da issue `#194`)

1. **Conjunto fechado de variáveis; variável desconhecida recusada ao salvar; variável sem valor remove a linha
   inteira.** ✅ Implementado em `packages/backend/src/modules/content/utils/render-template.ts`
   (`TEMPLATE_VARIABLES`, `validateTemplateVariables`, `UnknownTemplateVariableError`, `renderTemplate`) e
   `utils/template-facts.ts` (`buildTemplateFacts`). `ContentTemplatesService.create`/`.update`
   (`content-templates.service.ts:16-25,34-36,50-53`) chamam `validateTemplateVariables` antes de qualquer escrita.
   `{desconto}` nunca é calculado a partir de `price`/`originalPrice` (comentário em `template-facts.ts:20-30`
   documenta a simplificação: enquanto a issue `#184` — desconto verificado — não existir, a chave fica sempre
   ausente e a linha some, exatamente a regra pedida). Testado em `utils/render-template.spec.ts`,
   `utils/template-facts.spec.ts`, `content-templates.service.spec.ts`.
2. **`ChannelSignature` por canal, teto de caracteres, sem link nem variáveis de preço.** ✅ Modelo
   `ChannelSignature` em `prisma/schema.prisma:540-554` (migrations `20261105052203_validar_templates_de_conteudo` e
   `20261105052500_channel_signature_target_check`). `CreateChannelSignatureDto`/`UpdateChannelSignatureDto`
   (`dto/create-channel-signature.dto.ts`) têm `@MaxLength(300)` no corpo. `ChannelSignatureService`
   (`channel-signature.service.ts:12-25`) recusa `{link}`, `{preco}`, `{preco_original}`, `{desconto}` no corpo com
   400. Resolução "mais específico vence" (`connectionId` > `platform`) em `resolveForTarget`. Testado em
   `channel-signature.service.spec.ts`.
3. **`POST /content-templates/preview`: texto final + contador + avisos, nunca truncado.** ✅
   `ContentTemplatesController.previewTemplate` → `ContentPreviewService.preview`
   (`content-preview.service.ts:57-90`): renderiza com produto real (`affiliateLinkId`, escopado por `userId`) ou
   produto de exemplo fixo, resolve a assinatura do canal, calcula `charCount` pela tabela de
   `channel-char-limits.ts`, nunca corta o texto — só adiciona um aviso quando excede o limite. Testado em
   `content-preview.service.spec.ts` e `content-templates.controller.spec.ts` (inclusive 404 de template/produto/
   conexão de outro usuário).
4. **Template sem `{link}` recusado em canal de venda.** ✅ `ContentTemplatesService.getOwnedForUse`
   (`content-templates.service.ts:75-92`) lança 400 se `!templateHasLink(template.body)`, chamado pela prévia (e é o
   ponto único a usar para campanhas futuras). Decisão registrada em `design.md` D2 da change
   `validar-templates-de-conteudo`: todo `SocialPlatform` deste produto é canal de venda, não há canal
   "informativo" na lista atual.
5. **Limites por plano via `PlanAccessService`; `MaxLength` em todos os campos; `where: { userId }`.** ✅
   `PlanAccessService.assertCanCreateTemplate`/`.assertCanCreateChannelSignature`
   (`plan-access.service.ts:205-256`), usando `Plan.maxContentTemplates`/`Plan.maxChannelSignatures` (nulo =
   ilimitado, mesmo padrão dos outros limites do serviço) — nenhuma query ad hoc a `Plan`/`Subscription` nos
   services de `content`. `@MaxLength` em `name`/`body` de `CreateContentTemplateDto`/`UpdateContentTemplateDto`
   (100/4096) e no `body` de `ChannelSignature` (300). Todo `findFirst`/`findMany`/`update`/`delete` de
   `ContentTemplate` e `ChannelSignature` usa `where: { userId }` (direto ou via `updateOwned`/`deleteOwned`).
6. **Valores substituídos passam pelo escape do canal (`#72`) depois da substituição.** ✅ parcial, em andamento
   em outra sessão. `renderTemplate` devolve texto puro de propósito (nunca escapa HTML/markdown —
   `render-template.ts:84-90`); o escape é responsabilidade do publisher de cada canal, **depois** da substituição,
   como a issue pede:
   - **Telegram**: `TelegramPublisher` já escapa o texto final como HTML (`escapeTelegramHtml`,
     `telegram.publisher.ts:22-52`) antes de enviar com `parse_mode: 'HTML'`. Testado em
     `telegram.publisher.spec.ts`.
   - **Discord**: a issue `#194` cita como exemplo de aceite "valor de produto com `<`, `*` ou `@everyone` sai
     escapado para o canal (spec com Discord e Telegram)". Em `develop` hoje, `DiscordPublisher` **não** envia
     `allowed_mentions`, então `@everyone`/`@here` no texto de um produto pingaria o canal inteiro — gap real,
     rastreado como parte da issue `#72` (ainda `OPEN`). **No momento desta auditoria, outra sessão já está
     corrigindo exatamente isso**: branch local `fix/automation-dispatch-reliability`
     (worktree `wt-automation-dispatch-hardening`, commit `27fef07`, não publicado ainda) adiciona
     `allowed_mentions: { parse: [] }` ao payload do webhook do Discord — a mitigação correta é essa, não escapar o
     texto (ver `discord.publisher.spec.ts`, describe `DiscordPublisher — escape de canal (#72)`, atualizado nesse
     commit). Não reimplementado aqui para não colidir com esse trabalho em andamento.

## Conclusão

Dentro do que `#194` pede e do que é possível sem as issues `#125` (seleção elegível do workflow), `#184` (histórico
de desconto verificado), `#174` (composer) e `#99` (IA) — todas explicitamente "fora de escopo" ou dependência
listada na própria issue — **os 6 critérios de aceite estão implementados e testados em `develop`**, exceto a ponta
de Discord do critério 6, que está sendo fechada por outra sessão como parte da issue `#72` (commit local ainda não
publicado nesta auditoria). Nenhum código novo foi escrito por esta change: é só o registro da auditoria.

`yarn --cwd packages/backend test --testPathPattern="content|channel-signature|render-template|template-facts"` →
11 suites, 104 testes, todos verdes. `yarn --cwd packages/backend test --testPathPattern="campaigns.service|plan-access"`
→ 2 suites, 61 testes, todos verdes (sem regressão no único chamador de produção de `renderTemplate`).

## What Changes

Nada no comportamento do sistema. Esta change só documenta a auditoria acima; não há capability nova nem
`ADDED`/`MODIFIED Requirements` — a spec de `content-templates` já existe em
`openspec/changes/validar-templates-de-conteudo/specs/content-templates/spec.md` e continua válida como está.

### Fora de escopo

Fechar o gap de escape do Discord (`#72`): em andamento em outra sessão (ver critério 6 acima). Reabrir esta decisão
só se aquele trabalho não for mergeado.

## Impact

- Nenhum arquivo de código tocado.
- `openspec/changes/complete-content-templates-validation/` (esta pasta) documenta a auditoria para a issue `#194`.
