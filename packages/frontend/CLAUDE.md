@AGENTS.md

# Frontend (Next.js App Router + React + Tailwind)

Loaded when working in `packages/frontend`. Repo-wide rules are in the root `CLAUDE.md`.

## Commands (`cd packages/frontend`)

```bash
yarn dev            # next dev (:3000)
yarn type-check     # tsc --noEmit
yarn test           # Jest 30, tests colocated with source (e.g. src/lib/api.test.ts)
yarn test --testPathPatterns=<regex>   # one spec: plural flag (the singular one errors out on Jest 30)
yarn lint           # eslint . (no autofix): the whole frontend takes ~7 min and ~2 GB RAM
yarn eslint <paths> # only the files you touched (one file: ~13 s, ~1 GB). `yarn lint <paths>` does not narrow it:
                    # the script is `eslint .` and yarn only appends the arguments
                    # `bash scripts/ci-frontend.sh lint` lints just the files changed against origin/develop
```

Publishing: the `deploy.yml` workflow (job `frontend`, approval in environment `production-frontend`) builds with OpenNext and publishes the Cloudflare Worker `sil` (`docs/DEPLOY_CLOUDFLARE.md`);
never part of a normal change. Validate locally with `yarn ci:frontend` from the repo root
(`docs/PIPELINE_FRONTEND.md`).

## Layout (`src/`)

- `app/`: routes (`dashboard/`, `affiliate-links/`, `automations/`, `compose/`, `coupons/`, `products/`, `reports/`,
  `settings/`, `bots/`, `referral/`, `admin/`, `staff/`) plus public pages (`blog/`, `docs/`, `help/`, `privacy/`, `terms/`, `status/`).
  `app/providers.tsx` wires `ThemeProvider` (next-themes, class-based dark mode) and `AuthProvider`
  (`components/auth/auth-provider.tsx`).
- `components/` mirrors the backend domains (`affiliate-links/`, `automations/`, `products/`, `dashboard/`,
  `settings/`, `users/`, `reports/`, `bots/`) plus `ui/` (shadcn-style primitives), `magicui/` (animated),
  `layout/`, `auth/`.
- `lib/api.ts` is the API client: all backend calls go through it (or extend it), never ad hoc `fetch`.

## Rules

- Every page has its own `loading.tsx` with a skeleton shaped like the real screen (skills `skeleton-por-pagina`,
  `tipo-de-loading`); `src/app/loading-per-page.test.ts` fails when a route lacks it.
- Lists and filters: the backend returns already-filtered data via query params. Never fetch an unfiltered list and
  filter on the client.
- Styling: use the semantic tokens from `globals.css` (`bg-background`, `text-muted-foreground`, `bg-primary`,
  `border-border`, ...) instead of literal colors like `bg-gray-500`, so light and dark themes stay consistent.
