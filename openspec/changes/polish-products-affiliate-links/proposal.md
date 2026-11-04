## Why

Com o backend fora do ar (`localhost:3001`, `NEXT_PUBLIC_API_URL` em `src/lib/api.ts`), `/products` e `/affiliate-links` mostram o overlay do Next "Console AxiosError: Network Error". Quem sente: o usuário em dev e qualquer um com a API indisponível, que vê um erro técnico em vez de uma mensagem e uma saída.

Observado no código:

- `use-products-list.ts` e `loadLinks` em `affiliate-links-list.tsx` já têm `try/catch`, então o overlay vem de outra chamada. Suspeito principal: `console.error("Failed to refresh user:", error)` em `auth-provider.tsx` (~linha 147), pois o overlay do Next em dev exibe `console.error` como "Console ...". Outros suspeitos: Header e notificações. A tarefa 1 confirma por reprodução.
- Os erros de carga viram um `Alert` sem ação; `LoadError` (`components/ui/load-error.tsx`) e `getApiErrorMessage`/`getApiErrorStatus` (`lib/errors.ts`) já existem nesta branch (change `harden-screen-errors-and-a11y`, PR #247) e não são usados nessas telas. Ver também #244.
- `affiliate-links-list.tsx` tem 242 linhas, 10 `useState` e `useEffect` manual de carga, fora do padrão de `use-products-list.ts`.
- `/products` já tem skeleton, estado vazio simples, filtros e paginação via query (não há mais `h-64 animate-pulse`); falta feedback das ações excluir/ativar e o erro com retry.

## What Changes

- Falha de rede nas duas rotas mostra "Não foi possível conectar ao servidor." com `LoadError` e "Tentar novamente", que refaz a busca; falha nunca vira lista vazia. Nenhum `console.error` com o erro cru no caminho dessas rotas (origem definida na tarefa 1).
- `/affiliate-links`: hook `use-affiliate-links.ts` (padrão de `use-products-list.ts`), subcomponentes de lista de links e cartões de analytics, skeleton (`ui/skeleton.tsx`), estado vazio com botão para criar o primeiro link.
- `/products`: estado vazio com chamada para cadastrar o primeiro produto (distinto de filtro sem resultado), feedback de sucesso/erro de excluir e ativar/aprovar, erro de carga via `LoadError`. Filtros e paginação continuam por query ao backend.
- Testes: estender `products-list.test.tsx`; criar o da lista de links (sucesso, vazio, erro de rede com `api.get` rejeitando `Network Error`, retry).
- Fora de escopo: migrar textos para next-intl (#151; textos novos em pt fixo), mudar backend, fronteira de erro global (#226/#244), refatorar o formulário de link e o `MarketplaceTagsCard`. Cores só por tokens semânticos do `globals.css`.

## Dependência obrigatória

Executar DEPOIS de (1) `a11y-forms-live-regions-axe` (agente frontend, `LiveRegion` nas mesmas listas) e (2) do merge do PR #247 (`harden-screen-errors-and-a11y`). Se o #247 ainda não estiver na branch de trabalho, parar e referenciar essa change em vez de recriar `LoadError`/`errors.ts`. Preservar o `LiveRegion` já aplicado.

## Capabilities

### New Capabilities
- `frontend-products-affiliate-links`: estados de carga, vazio, erro de rede com retry e feedback de ações nas telas de produtos e links de afiliado.

### Modified Capabilities
Nenhuma.

## Impact

- `packages/frontend/src/components/products/` (`products-list.tsx`, `use-products-list.ts`, `products-list.test.tsx`).
- `packages/frontend/src/components/affiliate-links/` (`affiliate-links-list.tsx` dividido; novos `use-affiliate-links.ts`, subcomponentes e teste).
- Possível ajuste em `components/auth/auth-provider.tsx` conforme a tarefa 1.
- Sem migração, sem env novo, sem backend.
