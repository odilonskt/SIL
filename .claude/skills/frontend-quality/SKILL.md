---
name: frontend-quality
description: Lean checklist for accessible, responsive, resilient screens in the Next.js frontend - states, forms, keyboard, i18n/RTL, client-side safety. Used by the frontend agent.
---

Done = every box below for each new or changed screen. Reuse `components/ui` (Radix-based) before a new primitive.

## Accessibility (WCAG 2.2 AA)
- Native elements first (`button`, `a`, `label` + `input`). A clickable `div` is a defect.
- Every control has an accessible name; icon-only buttons get a translated `aria-label`.
- Keyboard-only works end to end: visible focus, logical order, focus returns after a dialog closes.
- Contrast 4.5:1 text (3:1 large text and UI) in light and dark: semantic tokens only, no literal colors.
- Meaning never by color alone. Field errors linked with `aria-describedby`; async results announced (`role="alert"`).
- `alt` on meaningful images, `alt=""` on decorative; honor `prefers-reduced-motion` on animations.

## Responsive
- Mobile first. Check 360, 768 and 1280 px: no horizontal scroll, tap targets >= 44px, tables scroll in a container or
  become cards.
- Long text must not break layout: `min-w-0`, `truncate`/wrap for URLs and long translations.

## States (every data view)
loading (skeleton) | empty (with the next action) | error (message + retry) | forbidden/not found.
Disable the submit while pending so a double click cannot send twice.

## Forms
Client validation is UX, the server decides. Show the server's field errors next to the field and keep what the user typed.

## i18n and RTL
All text through `messages/*.json` for every locale (`ar` is RTL; layout sets `dir`). Logical classes (`ms-`, `ps-`,
`text-start`), never left/right. Dates, numbers and currency via `Intl` for the active locale.

## Client safety
- No role, plan or price decision in the client. No secrets in `NEXT_PUBLIC_*`, URLs or logs.
- No `dangerouslySetInnerHTML` with untrusted content. External links `rel="noopener noreferrer"`; affiliate links
  `rel="sponsored noopener noreferrer"`.
- Lists come filtered and paged from the backend through `lib/api.ts`.

Gap today: no `error.tsx`/`loading.tsx` route boundaries under `app/`; add them for each new route.
