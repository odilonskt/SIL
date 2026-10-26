# Design

## Context

Backend em NestJS + Prisma 7.2 (suporta `findUnique({ where: { id, userId } })` via extended where-unique, mas isso não cobre `update`/`delete`, que continuam aceitando apenas o campo único em `where`). Status de posts de venda e campanhas hoje são `enum` no `schema.prisma` (`SalesPostStatus`, `CampaignStatus`) fixados em tempo de build. `MarketplaceProviderRegistry` resolve 40+ providers por injeção individual no constructor, um `if`/`switch` manual por marketplace. Frontend usa Tailwind com tokens semânticos já definidos em `globals.css`. **Correção pós-implementação**: ao contrário do assumido inicialmente, o frontend já tem um padrão formal de motion — `useMotionPreferences()` em `src/lib/motion.ts` (baseado em `motion/react`/Framer Motion, já usado em `Header`, `back-to-top-button`, componentes `magicui`) e uma regra global em `globals.css:180-199` que zera toda transição/animação CSS pura sob `prefers-reduced-motion: reduce`. O gap real não era "criar" esse padrão, e sim aplicar os primitivos existentes (`Skeleton`, `Button`/`Input`/`Dialog` já com `focus-visible`) de forma consistente nas telas. Ver proposal.md para motivação completa de cada frente.

## Goals / Non-Goals

**Goals:**
- Tornar a escrita escopada por dono atômica e reutilizável sem reescrever o schema ou introduzir uma camada de repositório genérica para todo o projeto.
- Tornar as transições de estado de post/campanha explícitas e validadas num único lugar, sem exigir migration de dado existente.
- Tornar a adição de um novo marketplace um caso de registro, não de edição de uma classe central.
- Aplicar um padrão de acessibilidade/motion a um conjunto definido de telas (não a 100% do frontend nesta change).

**Non-Goals:**
- Não migrar `SalesPostStatus`/`CampaignStatus`/`SubscriptionStatus` de enum Prisma para tabela de domínio relacional nesta change (ver Open Questions) — o problema real identificado é a ausência de uma máquina de estado explícita no código, não a representação do enum em si.
- Não introduzir um ORM/camada de repositório genérica cobrindo todos os módulos do projeto; o escopo fica nos services listados no proposal.
- Não redesenhar visualmente todas as telas do frontend; o padrão de acessibilidade/motion é definido como primitivos reutilizáveis e aplicado às telas listadas no proposal.

## Decisions

### 1. Escrita escopada: helper `updateOwned`/`deleteOwned`, não um repositório genérico
Em vez de uma camada de repositório por entidade (DDD "completo", maior superfície de mudança), adiciona-se um helper em `modules/shared/prisma/` com duas funções genéricas que recebem o delegate do Prisma (`prisma.socialConnection`, etc.), o `id`, o `userId` e os dados, e internamente fazem `updateMany({ where: { id, userId }, data })` / `deleteMany({ where: { id, userId } })`, verificando `count === 1` e lançando `NotFoundException` caso contrário. Mantém a mesma assinatura de uso (`id`, `userId`, `dto`) que os services já têm, trocando apenas o corpo do método — baixo risco de regressão.
- **Alternativa considerada**: extensão de client Prisma (`$extends`) que intercepta todo `update`/`delete` globalmente e injeta `userId`. Rejeitada por agora: exigiria marcar quais modelos são "owned" vs. administrativos (categorias, templates globais) de forma centralizada, e o ganho sobre o helper explícito é marginal para o número de services envolvidos (5).
- **Alternativa considerada**: manter `assertOwnership` (findFirst) + update por id, só adicionando teste de regressão. Rejeitada: não elimina a janela de corrida entre checagem e escrita, que é o problema estrutural apontado.

### 2. Máquina de estado em código, não em tabela de domínio
Transições de `SalesPostStatus`/`CampaignStatus` passam a ser centralizadas numa função/mapa único (`SALES_POST_TRANSITIONS: Record<SalesPostStatus, SalesPostStatus[]>`) usado por um método `transition(current, next)` que todo service chama antes de gravar um novo status — em vez de cada service atribuir a string diretamente. Os valores continuam sendo o enum Prisma existente.
- **Alternativa considerada**: tabela de domínio (`sales_post_status` com `code` como PK, FK em `SalesPost`), como a skill recomenda para dados de domínio mutáveis. Rejeitada nesta change porque os estados de post de venda não são configuráveis por usuário/admin nem crescem com frequência (ao contrário de plano/canal) — o problema relatado é a falta de uma máquina de estado explícita, não a necessidade de adicionar estados em runtime. Fica como Open Question caso o produto comece a precisar de estados customizados por usuário/plano.

### 3. Registro de marketplace via multi-provider token + Map
Cada provider passa a se auto-descrever (`static readonly marketplace: Marketplace`, ou decorator leve) e todos são injetados via um token (`MARKETPLACE_PROVIDERS`, `useFactory` no `MarketplaceModule` que lista os providers — a lista de classes ainda existe em um lugar, mas o `MarketplaceProviderRegistry` deixa de ter um parâmetro de constructor por provider e um `switch`/`if` manual, virando apenas `new Map(providers.map(p => [p.marketplace, p]))`). Na inicialização do módulo, valida duplicidade e loga quais marketplaces ficaram sem provider (consistente com os comentários já existentes no registry sobre Awin/TikTok/Lazada).
- **Alternativa considerada**: descoberta automática via glob/reflection de arquivos em `providers/`. Rejeitada: adiciona complexidade de build/tooling (webpack/ts-node precisam resolver os arquivos) para um ganho pequeno frente à lista explícita de classes no module.

### 4. Motion/acessibilidade: reusar os primitivos já existentes, não criar novos
**Revisado após implementação** (o plano original presumia que não havia padrão de motion — falso). Em vez de um hook novo, reusa-se `useMotionPreferences()` (`lib/motion.ts`) para qualquer animação JS futura e a regra global já existente em `globals.css` pra CSS puro — ambos já cobrem o requirement "transições respeitam movimento reduzido" sem nenhuma mudança. O trabalho real desta decisão foi: (a) consolidar loading states ad hoc (`animate-pulse` inline) no componente `Skeleton` já existente em `ui/skeleton.tsx`, e (b) verificar que os primitivos de interação já usados na tela (`Button`, `Input`, `Dialog`) já aplicam `transition-*` + `focus-visible` de forma consistente via `cva`/tokens semânticos — nenhuma classe nova foi necessária.
- **Alternativa considerada e descartada em runtime**: criar `useReducedMotion` próprio lendo `matchMedia` diretamente (chegou a ser implementado na task 4.1, depois removido). Seria um hook duplicado do `useMotionPreferences()` já existente — motivo pelo qual foi revertido assim que o `lint` expôs os arquivos `lib/motion.ts`/`globals.css`.
- **Alternativa considerada**: biblioteca de motion externa para toda a aplicação. Não se aplica mais como "alternativa" — o projeto já usa Framer Motion (`motion/react`) nos componentes decorativos/landing; as telas de produto (afiliados, automações, etc.) seguem em CSS transitions puro, o que é suficiente pros requirements da spec.

## Risks / Trade-offs

- [Trocar `assertOwnership` + update por `updateMany`/`deleteMany` muda o tipo de erro quando o recurso não existe em alguns fluxos que dependiam do objeto retornado pelo `update` original] → o helper deve re-buscar e retornar o registro atualizado (ou usar `updateMany` seguido de um `findFirst` dentro da mesma função) para manter a forma de resposta que os controllers já esperam; coberto por teste de integração por service migrado.
- [Centralizar transições de status pode esquecer um caminho existente que hoje seta status fora dos pontos já identificados] → mapear todos os pontos de escrita de `status` nos services afetados (sales-posts, campaigns) antes de migrar, usando o resultado da varredura como checklist.
- [Mudar a forma de injeção do `MarketplaceProviderRegistry` pode quebrar algum teste que mocka o constructor atual] → migração incremental: o `resolve()` público mantém a mesma assinatura e exceção (`NotImplementedException`), só a construção do Map muda.
- [Aplicar motion/acessibilidade só a algumas telas gera inconsistência temporária com o resto do app] → aceitável como trade-off desta change; releases seguintes estendem aos módulos restantes usando os mesmos primitivos.

## Migration Plan

1. Implementar e testar o helper `updateOwned`/`deleteOwned` isoladamente (sem migrar nenhum service ainda).
2. Migrar um service por vez (`content-templates` primeiro, por ser o mais simples) para validar o padrão antes de aplicar aos demais.
3. Implementar `transition()` e o mapa de transições para `SalesPostStatus`, aplicar em `sales-posts.service.ts`, depois em `campaigns.service.ts`.
4. Refatorar `MarketplaceProviderRegistry` por trás da mesma interface pública; rodar a suíte de testes de marketplace existente antes e depois para comparar.
5. Criar os primitivos de frontend e aplicar a uma tela por vez, começando pela de afiliados (mais simples) antes de automações/produtos/relatórios.
- Nenhum passo exige mudança de schema/migration de banco; rollback é reverter o commit de cada passo independentemente dos outros.

## Open Questions

- Se o produto passar a precisar de estados de post/campanha configuráveis por plano ou por integração externa, revisitar a Decision 2 e migrar para tabela de domínio — não necessário para o escopo atual.
