---
name: skeleton-por-pagina
disable-model-invocation: true
description: Cria ou revisa o skeleton (loading.tsx + esqueleto da tela) de cada página autenticada do frontend, no padrão do repo. Use ao adicionar uma rota nova, ao pedir "skeleton para a página X" ou ao auditar quais rotas ainda piscam sem esqueleto.
---

# Skeleton por página

Cada rota autenticada do `packages/frontend/src/app` precisa de um `loading.tsx` que mostre o **mesmo `DashboardShell`** da tela (menu e título não piscam) com o **esqueleto do corpo** dentro. O padrão já existe; não invente outro.

## Peças existentes

- `components/ui/skeleton.tsx`: `Skeleton` (bloco decorativo, `aria-hidden`, `animate-pulse motion-reduce:animate-none`) e `SkeletonRegion` (um por tela: `role="status"`, `aria-busy`, texto `sr-only`). Também há compostos (ex.: card-badge).
- `components/skeletons/page-skeletons.tsx`: um `XxxSkeleton({ label }: PageSkeletonProps)` por tela (Dashboard, Products, AffiliateLinks, Automations, Reports, Notifications, Profile, Settings, Credentials, Billing, Bots).
- `components/skeletons/route-loading.tsx`: `RouteLoading({ title, skeleton })` monta shell + esqueleto com o texto `States.loading` do i18n.

## Receita para uma rota `app/<rota>/`

1. Abrir `app/<rota>/page.tsx` e o componente de tela que ela renderiza; anotar o **layout real** (cabeçalho, filtros, cartões, tabela, lista, formulário) e os **títulos** usados no `DashboardShell`.
2. Em `page-skeletons.tsx`, adicionar `export function <Rota>Skeleton({ label }: PageSkeletonProps)` que reproduz esse layout com `Skeleton` (mesmas larguras, alturas e grid da tela; mesma quantidade aproximada de linhas/cartões). Um único `SkeletonRegion label={label}` por tela; blocos internos só decorativos. Se a tela já tem `LiveRegion` com o texto de carregando, não usar a região.
3. Criar `app/<rota>/loading.tsx`:
   ```tsx
   import { RouteLoading } from "@/components/skeletons/route-loading";
   import { <Rota>Skeleton } from "@/components/skeletons/page-skeletons";

   export default function Loading() {
     return <RouteLoading title="<mesmo título da tela>" skeleton={<Rota>Skeleton} />;
   }
   ```
4. Sem cor fixa: só tokens (`bg-muted`, `border`), para tema claro e escuro. Sem altura que difira da tela (evita salto de layout).
5. Teste em `components/skeletons/` (ou junto de `skeleton.test.tsx`): renderiza, tem `role="status"` com o `label`, e nenhum bloco é anunciado (`aria-hidden`).
6. Verificar local (o CI do GitHub está parado): `nice` + 1 worker, `tsc --noEmit`, eslint do arquivo, jest só do teste novo. Conferir no navegador com a rede lenta que não há salto ao trocar skeleton por conteúdo.

## Auditoria: quais rotas faltam

Rotas com `page.tsx` e sem `loading.tsx` (`find app -name page.tsx` x `find app -name loading.tsx`). Elegíveis: telas **autenticadas com dados** (admin/*, staff/*, affiliations, compose, coupons, dashboard/coupons, feedback, generations, referral, story-backgrounds, users, status). **Fora**: páginas públicas estáticas (blog, docs, precos, privacy, terms, help), auth (login, register, forgot/reset-password, redeem) e a raiz, que já tem `app/loading.tsx` genérico.

Ao pedir "uma skill de skeleton para cada página", fazer **uma rota por commit** (`feat(frontend): skeleton de <rota>`), em worktree próprio a partir de `origin/develop`; PR só com autorização do usuário na sessão.
