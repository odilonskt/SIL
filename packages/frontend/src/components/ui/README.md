# ui/ — padrão de acessibilidade, loading e motion

Convenções já aplicadas pelos primitivos deste diretório (`Button`, `Input`, `Dialog`, `Skeleton`, etc.) e que qualquer tela nova deve seguir compondo com eles em vez de recriar o padrão.

## Loading state: use `<Skeleton>` e os compostos, nunca um `div` ad hoc

`Skeleton` é um bloco decorativo (`aria-hidden`, `data-slot="skeleton"`, `bg-muted`, sem animação em loop). Para não repetir markup, componha:

- `SkeletonRegion`: o contêiner de um esqueleto (`role="status"`, `aria-busy="true"` e um único texto `sr-only` "Carregando…"; aceita `label` traduzido). Use um por tela. Onde a tela já tem uma `LiveRegion` com o texto de carregando, não use a região: renderize só os compostos e ponha `aria-busy` no contêiner da lista.
- `SkeletonPageHeader`, `SkeletonStatGrid` (2, 3 ou 4 colunas), `SkeletonCard`, `SkeletonList` (`card` ou `divided`), `SkeletonTable`, `SkeletonText`: espelham os paddings e as alturas de linha dos componentes reais, para não haver salto de layout.
- `components/skeletons/page-skeletons.tsx` tem um esqueleto por tela; o mesmo componente serve ao `loading.tsx` da rota (via `RouteLoading`, que mantém o `DashboardShell`) e à ramificação `isAuthLoading` da tela.

```tsx
if (isAuthLoading) return <ProductsSkeleton />;
...
{isLoading ? <SkeletonList count={3} /> : <ProductCards />}
```

Esqueleto nunca mostra número ou nome de exemplo, e usa só tokens semânticos.

## Interatividade: componha com `Button`/`Input`/etc., não escreva `<button>`/`<input>` cru

`Button` e `Input` já aplicam, via `cva`, a transição padrão (`transition-colors`/`transition-all duration-300 ease-out`) e o anel de foco visível (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`). Um `<button>` cru não ganha nada disso de graça.

Se um `<button>` cru for genuinamente necessário (ex.: um card inteiro clicável, onde `Button` não serve visualmente), replique manualmente a classe de foco:

```
focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
```

## Motion / `prefers-reduced-motion`

Já resolvido centralmente, não precisa de hook novo:

- **Animação CSS pura** (a maioria: hover, `Dialog`/`Sheet`/`Sidebar` abrindo, etc.): coberta pela regra global em `src/app/globals.css` (`@media (prefers-reduced-motion: reduce)`), que zera a duração de qualquer `transition`/`animation` automaticamente. Nenhuma classe extra é necessária por componente.
- **Animação via JS** (Framer Motion / `motion/react`): use `useMotionPreferences()` de `src/lib/motion.ts` e ramifique o `transition`/`animate` conforme `prefersReducedMotion`, em vez de reconsultar `matchMedia` no componente.

## Cor: prefira os tokens semânticos; se usar uma cor literal do Tailwind (`bg-green-500`, `text-amber-700`, etc.), confira o contraste

Tokens semânticos (`bg-primary`, `text-muted-foreground`, `border-border`, ...) já são garantidos pelo tema (claro/escuro) e já foram auditados. Uma cor literal (`-500`, `-600`, ...) usada numa combinação nova (ex.: ícone branco num card colorido) precisa ser conferida manualmente:

- Texto normal / ícone informativo: mínimo **4.5:1** contra o fundo.
- Texto grande (≥24px ou ≥19px bold) ou elemento gráfico/ícone decorativo-mas-funcional (badge, círculo de status): mínimo **3:1** (WCAG 1.4.11).

Branco em cima de uma cor Tailwind `-500` **não é garantidamente 3:1** — `amber-500`, `green-500`, `cyan-500`, `orange-500` e `emerald-500` falham com texto/ícone branco; `blue-500`, `purple-500`, `rose-500`, `red-500` passam. Quando a verificação falhar, suba o tom (`-500` → `-600`, e pra texto pequeno às vezes até `-700`/`-800`) até passar — não precisa de ferramenta: dá pra calcular luminância relativa (fórmula WCAG) a partir do RGB da cor.

## Checklist rápido pra uma tela nova

1. Loading state usa `<Skeleton>`.
2. Todo elemento clicável é `Button`/`Link`/outro primitivo do `ui/`, ou tem `focus-visible:ring-*` manual se precisar ser um `<button>` cru.
3. Nenhuma animação nova em JS sem passar por `useMotionPreferences()`.
4. Qualquer cor literal nova (fora dos tokens semânticos) teve o contraste conferido pros dois temas.
