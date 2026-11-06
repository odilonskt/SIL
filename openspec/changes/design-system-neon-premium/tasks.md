# Tasks

Executor: `frontend`. Antes de qualquer código, a decisão humana da cor (Pergunta aberta 1). Rode o Node a partir do Windows
(`CLAUDE.md`). A auditoria usa o navegador em `http://localhost:3000` (`docs/FRONTEND_UI.md`).

## 0. Decisões (humano)
- [ ] 0.1 **[HUMANO]** Escolher `#00FF88` (recomendado) ou `#39FF14`, decidir o escopo de `#E2E8F0` e o pacote Lucide Animated. Verificar com as decisões registradas em `design.md` D1/D2

## 1. Testes primeiro
- [ ] 1.1 Estender `src/app/globals-contrast.test.ts` com os pares de `frontend-neon-tokens` (`--primary-strong`, `--foreground`/`--muted-foreground` escuros sobre `--background`/`--card`/`--muted`). Verificar com `yarn --cwd packages/frontend test globals-contrast` falhando
- [ ] 1.2 Estender `src/lib/motion.test.tsx`: `Reveal`/`Stagger`/`Parallax` estáticos com movimento reduzido e no SSR, stagger limitado a 6 itens. Verificar com `yarn --cwd packages/frontend test motion` falhando
- [ ] 1.3 Estender `src/app/status/page.test.tsx`: latência arredondada, sem número em falha, bloco de integrações ausente em 404 e presente em 200. Verificar com `yarn --cwd packages/frontend test status` falhando

## 2. Tokens
- [ ] 2.1 `globals.css`: neon decidido, `--primary-strong`, `--foreground` escuro `#E2E8F0`, `--shadow-card`/`--shadow-raised`, `--font-mono` com a pilha do sistema. Verificar com `yarn --cwd packages/frontend test globals-contrast` passando
- [ ] 2.2 Trocar `text-primary` no tema claro por `text-primary-strong` onde a regra exigir. Verificar com `yarn --cwd packages/frontend test` e `rg -n "font-geist-mono|shadow-\[" packages/frontend/src` vazio

## 3. Movimento
- [ ] 3.1 Constantes em `lib/motion.ts` e primitivas `ui/reveal.tsx`, `ui/stagger.tsx` e `ui/parallax.tsx` sobre `motion` + `useMotionPreferences()`. Verificar com `yarn --cwd packages/frontend test motion` passando

## 4. Páginas (uma por commit, tabela D5)
- [ ] 4.1 Home: `BrandLogo` horizontal no herói, stagger em recursos, parallax decorativo e revisão de "Exemplo". Verificar com `yarn --cwd packages/frontend test minimal-ui-source home` e `curl -s http://localhost:3000/ | grep -c 'opacity:0'` = 0
- [ ] 4.2 Login/Cadastro (entrada única), Perfil (`LiveRegion`), Produtos (microinteração, stagger só na 1ª carga), Blog, Docs e Dashboard (só tokens). Verificar com `yarn --cwd packages/frontend test screens.a11y`
- [ ] 4.3 `/status`: latência do navegador e bloco de integrações condicional, com chaves nos 7 `messages/*.json`. Verificar com `yarn --cwd packages/frontend test status i18n`

## 5. Verificação
- [ ] 5.1 Verificar com `yarn --cwd packages/frontend type-check`, `test` e `lint`
- [ ] 5.2 **[HUMANO/verifier]** Rodar `scripts/a11y-audit.js` em 320/768/1440 px, claro/escuro, `ar` e toque, nas 9 páginas, e repetir com "reduzir movimento". Verificar com `horizontalScroll: false` e `axe.violations` vazio
- [ ] 5.3 Lighthouse mobile da Landing contra a linha de base de `redesign-site-shadcn-style`. Verificar com LCP e CLS sem piora

## Dependência fora deste pacote
- Contrato `GET /status/integrations` (`design.md` D6): abrir uma change de backend se o humano aprovar (Pergunta aberta 4). Enquanto ela não existir, o bloco fica oculto, sem bloquear esta change.
