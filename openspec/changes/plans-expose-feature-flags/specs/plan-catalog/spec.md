## ADDED Requirements

### Requirement: Catálogo de planos expõe flags de recursos
`GET /payments/plans` SHALL incluir `automaticModeEnabled` (boolean) e `maxAiGenerationsPerMonth` (inteiro) em
todos os planos retornados, sem expor campos internos além dos já selecionados.

#### Scenario: Plano pago com automação
- **Dado** um plano ativo PRO com `automaticModeEnabled = true`
- **Quando** o cliente chama `GET /payments/plans`
- **Então** o item PRO traz `automaticModeEnabled: true` e `maxAiGenerationsPerMonth` numérico

#### Scenario: Plano grátis
- **Dado** o plano FREE com o valor padrão do campo
- **Quando** o cliente chama `GET /payments/plans`
- **Então** o item FREE traz `automaticModeEnabled: false`

### Requirement: Flag persistida por migration nova
O model `Plan` SHALL ter `automaticModeEnabled Boolean @default(false)`, criado por uma NOVA migration que também
faz backfill ligando o campo onde `apiEnabled = true`; migrations existentes MUST NOT ser editadas.

#### Scenario: Backfill preserva quem já tem automação
- **Dado** um banco com planos `apiEnabled = true` e `apiEnabled = false`
- **Quando** a migration é aplicada
- **Então** `automaticModeEnabled` é `true` só nos planos com `apiEnabled = true`

#### Scenario: Migrations antigas intactas
- **Dado** a branch com a change aplicada
- **Quando** se executa `git diff --name-status main -- packages/backend/prisma/migrations`
- **Então** só aparece uma pasta nova (status `A`), nenhuma `M` ou `D`

### Requirement: Seed liga a automação nos planos pagos
O seed SHALL definir `automaticModeEnabled = true` nos planos pagos que já têm automação (os de `apiEnabled: true`) e
`false` em FREE e STARTER; rodar o seed duas vezes MUST produzir o mesmo estado.

#### Scenario: Seed idempotente
- **Dado** um banco já semeado
- **Quando** `yarn db:seed` roda de novo
- **Então** nenhum plano muda e FREE/STARTER seguem com `automaticModeEnabled = false`

### Requirement: Decisão de automação centralizada
`PlanAccessService` SHALL ser o único lugar que decide se o plano do usuário tem automação, e `PlanFeatureGuard` e
`CampaignsService` MUST consultá-lo; o resultado SHALL preservar o comportamento atual (assinatura válida e plano com
automação).

#### Scenario: Usuário sem automação é barrado
- **Dado** um usuário com plano FREE e assinatura válida
- **Quando** ele chama uma rota protegida por `PlanFeatureGuard`
- **Então** a resposta é 403 e `PlanAccessService` retornou `false`

#### Scenario: Assinatura expirada é barrada
- **Dado** um usuário com plano PRO e assinatura expirada
- **Quando** o serviço avalia o acesso à automação
- **Então** o resultado é `false`

### Requirement: Tabela de planos mostra linhas verdadeiras
`/precos` SHALL exibir a linha "Modo automático" (Incluído/Não incluído) e a de gerações de IA quando a API envia os
campos, e SHALL exibir uma linha informativa `marketplaces` em texto, sem número, com copy própria nos 7 idiomas. A
tabela MUST NOT conter linhas sobre monitor de grupos de WhatsApp, arte Stories/Status, horário ideal por IA, feed
curado por IA ou busca automática.

#### Scenario: Linha de automação aparece
- **Dado** a API retornando `automaticModeEnabled` em todos os planos
- **Quando** `/precos` renderiza
- **Então** a linha "Modo automático" mostra Incluído nos planos com a flag e Não incluído nos demais

#### Scenario: API antiga sem o campo
- **Dado** a API retornando planos sem `automaticModeEnabled`
- **Quando** `buildRows` roda
- **Então** a linha de automação não é gerada

#### Scenario: Linha de marketplaces sem número
- **Dado** qualquer resposta válida de planos
- **Quando** `/precos` renderiza
- **Então** existe a linha `marketplaces` com texto igual em todos os planos e sem valor numérico

#### Scenario: Idiomas completos e sem itens proibidos
- **Dado** os arquivos `packages/frontend/messages/*.json`
- **Quando** se busca a chave `Pricing.marketplaces` e termos de itens fora de escopo
- **Então** a chave existe em ar, en, es, ja, ko, pt e zh, e nenhum arquivo cita monitor de grupos
