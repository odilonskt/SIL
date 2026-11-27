---
name: tipo-de-loading
disable-model-invocation: true
description: Choose which loading pattern a frontend wait gets (nothing, skeleton, inline spinner, progress bar, lazy loading, preloader, interactive) and wire it with the repo's existing components. Use when building or reviewing any screen, button, upload, AI generation, image or heavy component in packages/frontend that waits on data, or when the user says "loading", "carregando", "spinner", "skeleton", "barra de progresso", "lazy loading", "preloader".
---

Pick by **how long the wait is** and **what is being waited on**, not by taste. Sources: NN/g response-time limits
(0.1 s / 1 s / 10 s), NN/g "Skeleton screens" and "Progress indicators", web.dev "The performance effects of too much
lazy loading". A loader never replaces making it faster.

## Decision table

| Wait | What | Use | Repo piece |
| --- | --- | --- | --- |
| < ~1 s | anything | **nothing** (a flash of loader looks slower). Delay showing a loader ~300 ms | — |
| page/route or a data region, ~1-10 s | layout is known | **skeleton** with the real layout | `Skeleton`, `SkeletonRegion`, `RouteLoading`; recipe: skill `skeleton-por-pagina` |
| a user action (save, send, login), ~1-10 s | no layout to preview | **inline spinner in the button** + button disabled + label kept ("Salvando…") | same markup as `components/auth/login-form.tsx` (`animate-spin` div) |
| > ~10 s, or known steps/bytes | upload, import, AI generation, multi-step | **progress bar** with % or "etapa 2 de 4", plus what is happening | `components/ui/progress.tsx` |
| below the fold | images, iframes, heavy widgets | **lazy loading**: `loading="lazy"` / `next/dynamic` with a skeleton fallback | `components/products/product-card.tsx` |
| first view / hero / LCP image | — | **never lazy**: `next/image` with `priority` | — |
| app opening / route change | — | **no preloader screen**: Next.js already streams HTML; `loading.tsx` covers routes | — |
| interactive loading (minigame) | — | **not for this product** (games only) | — |

Rule of thumb when two fit: skeleton beats spinner for content; spinner beats skeleton for an action; anything
> 10 s needs progress, not an endless spinner.

## Always
- **Accessibility:** one `SkeletonRegion` (`role="status"`, `aria-busy`, `sr-only` label) per region; decorative
  blocks `aria-hidden`. Spinners in buttons are `aria-hidden` and the button text says what is happening. Status
  changes without navigation go through `LiveRegion`. Animation has `motion-reduce:animate-none`.
- **No layout shift:** skeleton and lazy slots keep the final size (width/height/aspect), so content swaps in place.
- **Text from i18n** (`States.loading` and siblings in `messages/*.json`), never hard-coded.
- **Error and empty are states too:** a loader ends in content, `LoadError` (with retry) or an empty state. No
  infinite loaders: after a timeout show the error.
- **Keep what's on screen** while refetching (filters, pagination): show a small indicator, don't blank the list back
  to a skeleton.
- Tokens only (`bg-muted`, `border`): works in light and dark themes.

## Review checklist (one line each)
Wait class measured or estimated? Pattern from the table? Nothing for < 1 s? LCP image not lazy? Size reserved?
`role="status"` once? Error/timeout path? i18n text? `motion-reduce`?

Don't create a new Spinner/Loader component for one screen; if a 5th copy of the button spinner appears, extract it
to `components/ui/` in its own change.
