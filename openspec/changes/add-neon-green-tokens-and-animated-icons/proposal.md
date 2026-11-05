## Why

A home, o status, a docs e o dashboard usam tokens neutros (cinza) em `packages/frontend/src/app/globals.css`, sem identidade de cor. O plano de redesign minimalista (fase 1 de 5) pede verde neon como cor de destaque, ícones com micro-animação e espaçamento/raio padronizados, antes de mexer nas páginas (fases 2 a 5). Esta fase entrega só a base reutilizável.

## What Changes

- `globals.css`: `--primary`, `--primary-foreground`, `--accent`, `--ring` (e `--sidebar-primary`, `--sidebar-ring`) passam a usar verde neon em `:root` e `.dark`. Texto sobre neon usa foreground escuro; contraste AA (4,5:1 texto, 3:1 foco/ícone/UI).
- Padronização: componentes de `components/ui/` tocados por esta fase usam os tokens existentes (`--radius` / `rounded-*` e `px-gutter` / `p-card` / `py-section`) em vez de valores arbitrários de raio e espaçamento. Sem novos degraus de escala.
- Novo wrapper `AnimatedIcon` em `packages/frontend/src/components/ui/animated-icon.tsx`: recebe um ícone de `lucide-react` e aplica micro-animação com `motion`, lendo `useMotionPreferences()` de `lib/motion.ts`; com `prefers-reduced-motion` renderiza o ícone estático.
- A marca continua SIL (`components/brand/brand-logo.tsx`).

Fora de escopo:
- Dependência `lucide-animated` (não será adicionada; `lucide-react` e `motion` já estão no `package.json`).
- Guardian (selo, logo, seção): fica para a fase 2; nenhum arquivo de marca é alterado.
- Conteúdo da home (produtos de exemplo, copy global), status, docs, banner de cookies, modais e visual do dashboard (fases 2 a 5).
- Copiar texto, marca, imagens ou métricas de concorrentes (DivulgaNinja é só referência de UX).
- Novas strings i18n (o wrapper não tem texto visível; ícones decorativos usam `aria-hidden`).

## Capabilities

### New Capabilities
- `frontend-design-tokens`: tokens de cor (verde neon), raio, espaçamento e ícones animados do frontend.

### Modified Capabilities
- Nenhuma. `frontend-accessible-motion` já exige contraste 4,5:1; esta change apenas o cumpre com os novos tokens.

## Impact

- `packages/frontend/src/app/globals.css`, `packages/frontend/src/components/ui/animated-icon.tsx` (+ teste), ajustes pontuais de classes em `components/ui/*`.
- Sem migração, sem env, sem backend, sem nova dependência.
- O visual do dashboard muda de cor (efeito esperado dos tokens); regras de permissão intactas.
