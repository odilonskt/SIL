# Proposal

## Why

A varredura guiada pela skill `nestjs-seguranca-solid` mostrou que o padrão de checagem de posse (ownership) é consistente mas duplicado em quase todo service (`assertOwnership` + update/delete separados, não atômico); status de domínio (post de venda, campanha, assinatura) vive como string/enum solto sem uma máquina de estado explícita; o `MarketplaceProviderRegistry` cresceu para 40+ providers injetados manualmente no constructor, dificultando adicionar um novo marketplace; e o frontend não tem um padrão consolidado de acessibilidade, motion e densidade visual — cada tela resolve isso (ou não) à sua maneira. Consolidar essas quatro frentes agora evita que os mesmos problemas se multipliquem conforme o catálogo de marketplaces, automações e telas continua crescendo.

## What Changes

- Introduz um helper/repositório com escopo (`updateOwned`/`deleteOwned`) que substitui o par `assertOwnership` + `update/delete({where:{id}})` por uma única operação atômica (`updateMany`/`deleteMany` com `{id, userId}` + checagem de `count`), aplicado a `affiliate-links`, `social-connections`, `content-templates`, `automation/sales-posts`, `campaigns`.
- Modela o ciclo de vida de publicação (`SalesPost`/`SalesPostTarget`/`Campaign`) como uma máquina de estados explícita com transições nomeadas e validadas no domínio, em vez de atribuições diretas de string de status espalhadas pelos services.
- Refatora `MarketplaceProviderRegistry` para resolução via token de multi-injeção (`MARKETPLACE_PROVIDERS`) + mapa por `Marketplace`, eliminando a necessidade de editar o registry a cada novo provider (mantém o comportamento público de `resolve()`/`NotImplementedException` idêntico).
- Define e aplica um padrão de acessibilidade/fluidez/minimalismo no frontend (estados de loading, transições, foco de teclado, contraste, densidade visual) nas telas principais do dashboard (afiliados, automações, produtos, relatórios).
- **BREAKING**: nenhuma mudança de contrato de API pública é esperada; a refatoração é estrutural/interna. Caso algum endpoint precise mudar forma de resposta por causa da máquina de estados, será marcado explicitamente na spec correspondente.

## Capabilities

### New Capabilities
- `owned-resource-writes`: garante que toda escrita (update/delete) em recurso pertencente a um usuário seja escopada e atômica por construção, não por disciplina manual em cada service.
- `sales-post-lifecycle`: define os estados válidos e as transições permitidas de posts de venda e campanhas de automação, com revalidação no momento de cada transição.
- `marketplace-provider-registry`: define como um provider de marketplace é registrado e resolvido a partir do enum `Marketplace`, de forma extensível sem editar uma classe central a cada novo marketplace.
- `frontend-accessible-motion`: define o padrão de acessibilidade, transições e densidade visual que toda tela autenticada do dashboard deve seguir.

### Modified Capabilities
(nenhuma — este é o primeiro conjunto de specs do projeto; não há capability existente para revisar.)

## Impact

- **Backend**: `modules/affiliate-links`, `modules/social-connections` (automation), `modules/content`, `modules/automation/sales-posts.service.ts`, `modules/campaigns`, `modules/marketplace/marketplace-provider.registry.ts`, novo helper em `modules/shared` (reposit贸rio/base com escopo).
- **Banco**: possível tabela de domínio para estados de publicação (`sales_post_status` ou equivalente) e/ou tabela de transições, substituindo os enums `SalesPostStatus`/`SalesPostTargetStatus` atuais em `schema.prisma` — avaliado em design.md antes de decidir migration vs. manter enum com validação central.
- **Frontend**: `packages/frontend/src/components/**` (dashboard, automations, affiliate-links, products, reports) e tokens Tailwind semânticos já existentes em `globals.css`.
- **Sem mudança de contrato público de API** esperada; refatoração interna + hardening.
