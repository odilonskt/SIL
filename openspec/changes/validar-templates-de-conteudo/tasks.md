## 1. Schema e migração de dados (agente: backend)

- [ ] 1.1 `schema.prisma`: novo modelo `ChannelSignature` (`id`, `userId`, `connectionId String?`, `platform
  SocialPlatform?`, `body String`, `createdAt`, `updatedAt`; `@@unique([userId, connectionId])` e
  `@@unique([userId, platform])` com `connectionId`/`platform` nulos tratados — checar se o Postgres do projeto
  precisa de índice parcial para isso; `Plan.maxContentTemplates Int?` e `Plan.maxChannelSignatures Int?` (nulo =
  ilimitado, padrão de `maxAffiliateLinksPerMonth`). Gerar migration. Verificar com
  `yarn --cwd packages/backend prisma:generate && yarn db:migrate`
- [ ] 1.2 Script de migração de dados: converter `ContentTemplate.body` existente da sintaxe `{{productName}}` etc.
  para a nova (tabela de tradução em `design.md` D1); templates que usem `{{productDescription}}` ou
  `{{couponDiscount}}` (sem par no conjunto novo) SHALL ser listados num relatório, não convertidos
  silenciosamente. Verificar com `grep -rn "{{" packages/backend/prisma` (o script, não a migration de schema)

## 2. Testes vermelhos (agente: backend)

- [ ] 2.1 `render-template.spec.ts` (ou arquivo renomeado): nova sintaxe `{nome}` etc.; variável fora do conjunto
  fechado lança erro de validação com a lista de variáveis válidas; linha com variável sem valor é removida inteira
  (inclusive linha com múltiplas variáveis, uma sem valor); escape de canal não ocorre dentro da função de render.
  Verificar com `yarn --cwd packages/backend test render-template` (casos novos falham)
- [ ] 2.2 `content-templates.service.spec.ts`: criar/atualizar recusa variável desconhecida (400, nada salvo); recusa
  template sem `{link}`; `where: { userId }` em `findAll`/`update`/`remove`; limite de templates do plano (403 no
  limite, via `PlanAccessService` mockado, sem query direta a `Plan`). Verificar com
  `yarn --cwd packages/backend test content-templates.service`
- [ ] 2.3 Novo `channel-signature.service.spec.ts`: recusa assinatura com `{link}`/`{preco}`/`{preco_original}`/
  `{desconto}` no corpo; resolução "mais específico vence" (`connectionId` > `platform` > nenhuma); limite de
  assinaturas do plano; `where: { userId }`. Verificar com
  `yarn --cwd packages/backend test channel-signature.service` (arquivo novo, casos falham por módulo inexistente)
- [ ] 2.4 Novo `content-templates.controller.spec.ts` (preview): `POST /content-templates/preview` sem `productId` usa
  produto de exemplo; texto acima do limite do canal devolve texto completo + aviso (nunca truncado); `{link}`
  ausente gera aviso/recusa conforme regra; template de outro usuário dá 404. Verificar com
  `yarn --cwd packages/backend test content-templates.controller`
- [ ] 2.5 `campaigns.service.spec.ts` existente: `runOnce` continua pulando ofertas sem cupom válido quando o
  template usa `{cupom}`/`{validade}` (equivalente aos antigos `{{couponCode}}` etc.) e continua anexando
  `AFFILIATE_DISCLOSURE` — não pode regredir com a troca de sintaxe. Verificar com
  `yarn --cwd packages/backend test campaigns.service`
- [ ] 2.6 DTOs: `@MaxLength` em `name`/`body` de `CreateContentTemplateDto`/`UpdateContentTemplateDto` e no corpo de
  `ChannelSignature`; valor acima do limite é 400. Verificar com `yarn --cwd packages/backend test content-templates`

## 3. Implementação (agente: backend)

- [ ] 3.1 `render-template.ts`: nova sintaxe de chave simples, validação de variável fechada (lança erro com lista),
  remoção de linha para variável sem valor; `template-facts.ts` com as novas chaves pt-BR. Verificar com
  `yarn --cwd packages/backend test render-template`
- [ ] 3.2 `content-template-presets.ts`: migrar os 5 presets para a nova sintaxe. Verificar com
  `yarn --cwd packages/backend test content-templates`
- [ ] 3.3 `content-templates.service.ts`: validação de variável ao `create`/`update`; exigência de `{link}`;
  `PlanAccessService.assertCanCreateTemplate(userId)` novo método. Verificar com
  `yarn --cwd packages/backend test content-templates.service`
- [ ] 3.4 Novo `channel-signature.service.ts` + `channel-signature.controller.ts` (ou rotas no controller existente):
  CRUD escopado por `userId`, validação de corpo (sem `{link}`/variáveis de preço), resolução por
  conexão/plataforma, `PlanAccessService.assertCanCreateChannelSignature(userId)`. Verificar com
  `yarn --cwd packages/backend test channel-signature`
- [ ] 3.5 Tabela de limite de caracteres por canal (`design.md` D3) em módulo único, reaproveitável por
  `gerar-copy-ia-por-canal-e-idioma`. Verificar com `yarn --cwd packages/backend type-check`
- [ ] 3.6 `POST /content-templates/preview`: renderiza com produto real ou de exemplo, aplica assinatura resolvida,
  calcula `charCount` pela tabela do canal, monta `warnings` sem truncar. Verificar com
  `yarn --cwd packages/backend test content-templates.controller`
- [ ] 3.7 `PlanAccessService`: dois métodos novos (`assertCanCreateTemplate`, `assertCanCreateChannelSignature`),
  usando `Plan.maxContentTemplates`/`Plan.maxChannelSignatures`; não alterar métodos existentes. Verificar com
  `yarn --cwd packages/backend test plan-access`
- [ ] 3.8 `CampaignsService.runOnce`: ajustar chamada a `renderTemplate`/`buildTemplateFacts`/`templateUsesCoupon`
  para a nova sintaxe/chaves, sem mudar o comportamento de pular oferta sem cupom nem o disclosure. Verificar com
  `yarn --cwd packages/backend test campaigns.service`
- [ ] 3.9 Fechamento do grupo. Verificar com
  `yarn --cwd packages/backend test && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend build`
  (nunca `yarn lint`, que reescreve arquivos)

## 4. Documentação (agente: backend)

- [ ] 4.1 Documentar o conjunto fechado de variáveis e a tabela de limite por canal em um doc de referência do
  módulo `content` (ou Swagger da rota de preview). Verificar com
  `grep -rn "preco_original" packages/backend/src/modules/content`

## 5. Workflow follow-up (agentes: qa, reviewer, security, devops)

- [ ] 5.1 `qa`: variável desconhecida recusada com lista; desconto sem verificação remove linha; texto acima do
  limite nunca é truncado; produto de outro usuário dá 404 na prévia e no uso; template sem `{link}` recusado em
  canal de venda; AT&T/Men's em Discord e Telegram saem corretamente escapados pelo publisher. Verificar com
  `gh issue list --state open --search "[qa] validar-templates-de-conteudo"` vazio
- [ ] 5.2 `reviewer` e `security` (toca `PlanAccessService` compartilhado e dados por usuário), depois `devops` (nova
  migration), e só então `openspec archive` após a revisão.
