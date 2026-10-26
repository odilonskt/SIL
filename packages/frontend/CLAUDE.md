@AGENTS.md

# Frontend (Next.js App Router + React + Tailwind)

Loaded when working in `packages/frontend`. Repo-wide rules are in the root `CLAUDE.md`.

## Commands (`cd packages/frontend`)

```bash
yarn dev            # next dev (:3000)
yarn type-check     # tsc --noEmit
yarn test           # Jest, tests colocated with source (e.g. src/lib/api.test.ts)
yarn lint           # eslint . (no autofix)
```

## Layout (`src/`)

- `app/`: routes (`dashboard/`, `affiliate-links/`, `automations/`, `products/`, `reports/`, `settings/`, `bots/`,
  `admin/`, `staff/`) plus public pages (`blog/`, `docs/`, `help/`, `privacy/`, `terms/`, `status/`).
  `app/providers.tsx` wires `ThemeProvider` (next-themes, class-based dark mode) and `AuthProvider`
  (`components/auth/auth-provider.tsx`).
- `components/` mirrors the backend domains (`affiliate-links/`, `automations/`, `products/`, `dashboard/`,
  `settings/`, `users/`, `reports/`, `bots/`) plus `ui/` (shadcn-style primitives), `magicui/` (animated),
  `layout/`, `auth/`.
- `lib/api.ts` is the API client: all backend calls go through it (or extend it), never ad hoc `fetch`.

## Rules

- Lists and filters: the backend returns already-filtered data via query params. Never fetch an unfiltered list and
  filter on the client.
- Roles and permissions are decided by the backend; never trust a role claim from the frontend.
- Styling: use the semantic tokens from `globals.css` (`bg-background`, `text-muted-foreground`, `bg-primary`,
  `border-border`, ...) instead of literal colors like `bg-gray-500`, so light and dark themes stay consistent.
