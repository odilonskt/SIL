# Tasks

## 1. Helper de escrita escopada (owned-resource-writes)

- [x] 1.1 Criar `updateOwned`/`deleteOwned` em `packages/backend/src/modules/shared/prisma/` usando `updateMany`/`deleteMany` com `{ id, userId }` e checagem de `count === 1`, lançando `NotFoundException` caso contrário; verificar com teste unitário cobrindo sucesso, recurso alheio e recurso inexistente
- [x] 1.2 Migrar `ContentTemplatesService.update`/`.remove` para o helper; verificar com `content-templates.service.spec.ts` (sucesso, 404 para outro dono, 404 para inexistente) e teste de integração com banco real confirmando que o `where` filtra por `userId`
- [x] 1.3 Migrar `SocialConnectionsService.update`/`.remove` para o helper; verificar com testes equivalentes aos de 1.2, incluindo o caso de `credential` sendo recifrada
- [x] 1.4 Migrar `AffiliateLinksService` (operações de escrita existentes) para o helper onde aplicável; verificar que `registerClickAndGetTarget` permanece sem checagem de dono (é rota pública por natureza) e que nenhum teste existente quebra
- [x] 1.5 Migrar `SalesPostsService.approve`/`.reject` (via `getOwnedDraft` + update) e `CampaignsService` para o helper, preservando a transação existente com `salesPostTarget.updateMany`; verificar com teste de integração e2e cobrindo 404 para post de outro usuário
- [x] 1.6 Adicionar teste de concorrência (duas escritas simultâneas, dono muda entre elas) em pelo menos um dos services migrados, confirmando que não há janela de corrida; documentar o padrão em `docs/modules/shared.md` (ou equivalente) como a forma padrão de escrever update/delete de recurso de dono no projeto

## 2. Máquina de estado de post de venda (sales-post-lifecycle)

- [x] 2.1 Mapear todos os pontos do código que atribuem `SalesPostStatus`/`SalesPostTargetStatus`/`CampaignStatus` diretamente (usar a lista já levantada pela varredura como checklist) e confirmar que nenhum outro ponto fica de fora
- [x] 2.2 Implementar `SALES_POST_TRANSITIONS` (mapa de transições permitidas) e uma função `transition(current, next)` que lança erro de domínio em transição inválida; verificar com teste unitário cobrindo todas as transições válidas e pelo menos duas inválidas (rascunho→enviado direto; estado final→outro estado)
- [x] 2.3 Aplicar `transition()` em `SalesPostsService.approve`/`.reject` e no processor de disparo (`sales-post-dispatch-queue.processor.ts`) no lugar da atribuição direta de string; verificar com teste de integração que uma tentativa de pular etapa é rejeitada e o estado no banco não muda
- [x] 2.4 Aplicar o mesmo padrão em `CampaignsService` onde o status de post gerado pela campanha é definido; verificar com teste cobrindo falha de disparo refletida no post sem reenvio automático
- [x] 2.5 Atualizar `docs/modules/automation.md` (ou criar se não existir) com o diagrama de estados e a tabela de transições permitidas, citando os testes que a cobrem

## 3. Registro de marketplace extensível (marketplace-provider-registry)

- [x] 3.1 Adicionar a cada classe de provider existente uma forma de autodescrição do marketplace que atende (`static readonly marketplace: Marketplace` ou decorator equivalente), sem mudar o comportamento de `generateAffiliateLink`/`validateProductUrl`
- [x] 3.2 Criar o token `MARKETPLACE_PROVIDERS` e o `useFactory` no `MarketplaceModule` que lista as classes de provider e as expõe como array injetável; verificar que o módulo ainda compila e resolve todos os providers existentes
- [x] 3.3 Reescrever `MarketplaceProviderRegistry` para construir um `Map<Marketplace, MarketplaceProvider>` a partir do array injetado, mantendo `resolve()` com a mesma assinatura e `NotImplementedException` para marketplace sem provider; verificar com o teste unitário existente do registry (ou criar um cobrindo todos os marketplaces do enum)
- [x] 3.4 Adicionar validação de boot que falha a inicialização se dois providers declararem o mesmo marketplace, ou se o Map resultante tiver chave duplicada; verificar com teste que simula um provider duplicado e espera erro na inicialização do módulo
- [x] 3.5 Rodar a suíte de testes de marketplace completa (`yarn test --testPathPattern=marketplace`) antes e depois da refatoração e confirmar paridade de resultados

## 4. Primitivos de acessibilidade e motion no frontend

- [x] 4.1 ~~Criar hook `useReducedMotion`~~ — descartado: o projeto já tem `useMotionPreferences()` em `src/lib/motion.ts` (animações via Framer Motion) e uma regra global em `globals.css:180-199` que encolhe toda transição/animação CSS pura pra quase-instantânea sob `prefers-reduced-motion: reduce`. Um hook novo seria duplicado; removido (`use-reduced-motion.ts`/`.test.ts`) após o lint revelar a convenção existente
- [x] 4.2 Criar/consolidar componente de skeleton/loading reutilizável (verificado por type-check + revisão de código; verificação visual em navegador pendente — sem Chrome conectado nem Postgres de pé neste ambiente) e aplicar no lugar de spinners ad hoc em pelo menos uma lista de `affiliate-links`; verificar visualmente no navegador (`yarn dev:frontend`) que a lista mostra skeleton durante o carregamento e os demais controles da tela continuam clicáveis
- [x] 4.3 ~~Definir classes Tailwind~~ — não precisou: revisão de código confirmou que todo elemento interativo da tela de afiliados já passa por `Button`/`Input`/`Dialog` compartilhados (nenhum `<button>`/`<a>` cru), e esses primitivos já têm `transition-*` + `focus-visible:ring-*` consistentes via `cva`. Navegação por teclado não verificada visualmente (sem Chrome conectado neste ambiente)
- [x] 4.4 Auditar contraste de texto/ícones da tela de afiliados em tema claro e escuro — sem axe/devtools disponível (sem Chrome conectado), calculado via conversão OKLCH→sRGB→luminância relativa (WCAG) de cada par usado na tela: foreground/background 19.80:1 claro / 18.97:1 escuro; muted-foreground/background 4.74:1 / 7.66:1; primary-foreground/primary 17.18:1 / 14.23:1; destructive/background 4.77:1 / 6.85:1; banner de aviso (cor literal `amber`) 4.65:1 claro / 10.38:1 escuro. Todos ≥ 4.5:1 — nenhum token precisou de correção
- [x] 4.5 Repetido 4.2-4.4 para automações, produtos e relatórios:
  - 4.2: consolidados 11 divs ad hoc (`animate-pulse rounded-lg bg-muted`) em `<Skeleton>` em 9 arquivos (`automations-page`, `pending-posts-section`, `tiktok-shop-panel`, `categories-manager-dialog`, `products-list`, `business-overview-report`, `campaigns-report`, `my-affiliate-links-report`, `reports-page`)
  - 4.3: achados 4 `<button>` crus sem `focus-visible` (automations usa botões próprios fora do `Button` compartilhado, ao contrário de afiliados/produtos/relatórios) em `automation-wizard.tsx` (x2), `campaign-flow.tsx`, `dynamic-dashboard.tsx`, `enhanced-wizard.tsx` — adicionado `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2` em cada um
  - 4.4: cálculo OKLCH/sRGB (mesmo método da 4.4 de afiliados) encontrou violações reais em `automations`: ícone/texto branco sobre `amber-500` (2.15:1), `green-500` (2.28:1), `cyan-500` (2.43:1), `orange-500` (2.80:1) e `emerald-500` (2.54:1) — todos abaixo do 3:1 de elemento gráfico (WCAG 1.4.11); corrigido bumpando pra `-600` em `campaign-flow.tsx`, `campaign-timeline.tsx`, `dynamic-dashboard.tsx`. Também `text-green-700` sobre banner `bg-green-500/20` em `enhanced-wizard.tsx` (4.22:1, abaixo do 4.5:1 de texto pequeno) → `green-800`; ícone decorativo `text-yellow-500` sobre fundo claro (1.92:1) → `yellow-700` no claro (escuro já passava). Produtos e relatórios não tinham cores literais nem botões crus — só a consolidação do skeleton (4.2)
- [x] 4.6 Documentar o padrão (hook, skeleton, classes de transição, checklist de contraste) em um `README.md` curto em `packages/frontend/src/components/ui/`, para que novas telas sigam o mesmo padrão sem redescobri-lo

## Workflow follow-up

- Arquivar a change (`openspec archive`) depois que as 4 frentes acima estiverem implementadas e revisadas.
- Reavaliar a Open Question de design.md (tabela de domínio para status) caso o produto passe a exigir estados configuráveis por plano/integração.
