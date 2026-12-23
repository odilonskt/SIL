# Design system SIL (Apple clean)

Fonte: artifact "SIL design system" (https://claude.ai/artifact/BE6RjJVF3sxw3fXqKrpFLL). Tokens em `packages/frontend/src/design-system/tokens.json`; aplicados em `packages/frontend/src/app/globals.css`. Skill: `.claude/skills/design-system-sil/SKILL.md`.

SIL is a tool for people who share affiliate products in messaging channels (Telegram, Discord, WhatsApp). The interface is clean, with generous spacing, in the Apple spirit of clarity, deference and depth: one main action per screen, content as the protagonist, clear layers.

## Content fundamentals

- Write in Brazilian Portuguese first; every string also exists in the 7 app languages (pt, en, es, zh, ja, ko, ar). A missing key breaks the screen, so add a new key to all 7 files.
- Keep copy short. Button = verb + object: "Publicar agora", "Agendar post", "Gerar novo QR", "Excluir bot". Titles are sentences, not slogans.
- Never promise sales, income or commissions, in any screen, example or empty state. SIL automates publishing; results depend on the audience. Show values as "Exemplo" until real data exists, and show `—` for unknown numbers.
- WhatsApp is an unofficial channel (Baileys). Always ask opt-in with the risk term first: the checkbox starts unchecked and the QR code does not appear without the user's tick.
- Store keys are per user. Say "sua chave de loja", never imply a shared key.
- Errors say what happened and what to do, with "Tentar de novo". No stack traces, no codes in the UI.
- When the product blocks an action, use `RuleBlock`: the title names what was blocked, `Regra` names the exact rule (repeated text: the same text cannot go to the same group again within 24 h; quiet window), and `Tentar de novo` says when it opens again or what to change. Never a generic "erro".

## Visual foundations

- Color: use only semantic tokens. `background` is the page, `card` the layer over it, `muted` the inset surface, `foreground` the text, `muted-foreground` secondary text. Light and dark share the same semantics; pick by `data-theme`.
- Neon green (`primary`) is the main action and nothing else: one `Button` primary or one highlighted `StatCard` per screen. Never set text in `primary` (it fails on light); for green text or icons use `primary-text`. Text and icons on a neon fill use `primary-foreground`.
- `success`, `warning` and `destructive` are state, each with its `-soft` fill, and always carry a word or icon next to them. Success is a deeper green than `primary` so the two are never confused.
- Type: `body` for reading text (45 to 75 characters per line, `max-w-prose`), `label` for form labels and buttons, `title-lg` for the page title, `stat` for big numbers. Put more space above a heading than below it. The font is the system stack with SF Pro first.
- Spacing: 8 pt grid, steps `space-1` to `space-7` (8, 16, 24, 32, 48, 64, 96). Page gutter `gutter` (16px, 24px from sm). Sibling blocks 8, 16, 24 or 32px. Sections: `space-6` on mobile, `space-7` from md. Never ad-hoc spacing such as `py-[72px]`.
- Cards: `radius-card` (20px), `card` fill, 1px `border`, padding 20px below sm and `card-padding` (24px) from sm. Controls use `radius-md` (8px; base `--radius` is 10px), pills and switches `radius-full`, dialogs `radius-sheet`.
- Depth: layers are clear: panel over content, dialog over panel. `shadow-layer` only on layers that float; a resting card has a border, not a shadow.
- Focus: every control shows a solid 3px ring in `ring` with 2px offset. Hit areas are at least `target-min` (24px) everywhere and `target-touch` (44px) on touch; Button and Input rise by themselves.
- Contrast: text 4.5:1, large text, icons and control borders 3:1, in both themes. Control borders use `input`, not `border`.
- Motion: 150 ms (`duration-fast`) for hover and tab changes, 200 ms (`duration-base`) for fades, 400 ms (`duration-slow`) for sheets and panels, always `ease-out`. At most one effect per screen, no loops (the local button spinner is the exception; skeletons are static), no count-up on numbers. Page entrance is 300 ms (fade and 6px rise, `animate-page-in`); card and list grids may use `stagger-in` (one-shot, 40ms per child, capped at 200ms). With reduced motion, switch instantly.
- Icons: use one outline icon family at 20px, inline SVG, in `foreground` or `muted-foreground`. Do not use emoji as icons.

## Navigation

- The sidebar holds `NavItem`s in groups (for example "Jornada de conteúdo": Links, Compor, Agendar, Publicar, Acompanhar; and "Workspace": Produtos, Canais, Configurações). The content flow runs Produto, Link, Compor, Agendar, Publicar, Acompanhar. The current item is `foreground` ink, not neon.
- The header carries the page title, search and the account; session alerts (for example a dropped WhatsApp session) appear there as a `warning` `Alert` with "Reconectar".
- Below 768px the sidebar becomes a panel opened from the header, the main action sits at the bottom in full width, tables become cards below 640px (`table-stack`, each cell with `data-label`; keep `role="table"`, `rowgroup`, `row`, `columnheader`, `cell` so screen readers keep the structure), and a `Dialog` becomes a bottom sheet. The public menu becomes a panel below 1024px. The source states two different cut-offs, to be confirmed; do not invent a third.
- Nothing scrolls horizontally from 320px, even at 200% zoom; a table scrolls inside its own container.

## Screen states and forms

- Every data screen has four states, each designed: loading (a `Skeleton` with the same shape as the list), empty (explains and offers the first action), error (a "Tentar de novo" button, no technical detail) and data. An async action shows a local indicator and never freezes the screen.
- Forms: the label is always visible; a placeholder never replaces it. The error is tied to its field and announced; on submit, focus goes to the first invalid field. Use the right `autoComplete` (e-mail, password, 2FA code). Destructive actions ask for confirmation in a `Dialog` that names the object and the consequence.
- Skip link is the first focusable item; landmarks are header, nav, main and footer; icon buttons have an accessible name; dynamic changes (menu, visible password, unread count) are announced with a polite live region.

## Languages and RTL

- Use `start` and `end`, never `left` and `right`. Arabic mirrors the layout: labels, icons and links move to the right side; the `Switch` thumb mirrors too. Numbers and Latin names stay left-to-right inside RTL text.
- Validate at 320, 390, 768, 1024 and 1440px, in light, dark and RTL.

## Components

Screen building blocks in `components/ui/`: `PageHeader` (description and one primary action, no heading), `EmptyState`, `RuleBlock`. Compose screens from these components only; each has a README with what you provide and its do's and don'ts: `Button`, `Input`, `Checkbox`, `Switch`, `Card`, `StatCard`, `Badge`, `Alert`, `RuleBlock`, `Skeleton`, `NavItem`, `Dialog`. They follow the shadcn pattern (small, composable, tokens only). Mount them with the bundle `window.SIL`.

## Screens and the WhatsApp flow

Design per group: public pages, authentication, content, offers, automation, tracking, account, admin and staff. Each screen exists at desktop 1440 and mobile 390. The WhatsApp connection has six states, in order: disconnected, term accepted, waiting for QR (large QR, validity, "Gerar novo QR"), connected (masked number, last check), group choice (only groups where the number is admin; a group outside the rule is disabled with the reason), and session dropped.

## Logos

No logo files are in this system. Set "SIL" in `display` type until the real marks are added under `assets/Logos/`; never redraw the SIL mark or an integrated store's logo.
