Regra de todas as fatias: o `frontend` implementa, termina com `READY FOR QA`; o `qa` revisa (teclado, axe, 320/768/1280 px,
reduced-motion, idiomas, CTA), roda os testes, abre `[qa]` por defeito e não corrige código de produto. FAIL volta ao
`frontend`; PASS libera a próxima fatia. Node pelo PowerShell/Windows, não pelo WSL. Testes antes do código.

## 1. Tokens, header e axe (executor: frontend)

- [x] 1.1 Teste axe da Landing (#256): estender `src/test-utils/screens.a11y.test.tsx` com a Landing em `pt` e `en`, usando `src/test-utils/axe.tsx`; se a tarefa 4.1 de `a11y-forms-live-regions-axe` já o criou, reaproveitar. Verificar com `yarn --cwd packages/frontend test a11y`.
- [x] 1.2 Teste primeiro: landmarks, skip link, `aria-current` e `lang` no seletor de idioma, header sem `backdrop-blur`. Verificar com `yarn --cwd packages/frontend test site-header language-switcher` (falha antes).
- [x] 1.3 Ajustar tokens em `globals.css` (`scroll-padding-top` = altura do header, easing e duração) e evoluir `site-header.tsx` com CTA "Começar grátis" para `/register`, sem tocar `minimal-ui-source.test.ts`. Verificar com `yarn --cwd packages/frontend test minimal-ui-source site-header`.
- [ ] 1.4 Revisão `qa` da fatia 1. Verificar com `yarn --cwd packages/frontend test` (verde) e o veredito do `qa` (PASS).

## 2. Hero e garantias (executor: frontend)

- [x] 2.1 Testes primeiro: selo "Exemplo" com `aria-label` em cada card, ausência de `data:image`, herói sem magicui, CTA único. Verificar com `yarn --cwd packages/frontend test hero minimal-ui-source` (falha antes).
- [x] 2.2 Criar `components/home/demo-offers.ts` (dados fictícios, imagens locais em `public/`, `next/image`) e evoluir `hero-section.tsx` com cards empilhados e a barra de garantias (só fatos verdadeiros, sem avaliações nem "#1"). Chaves em `messages/*.json` nos 7 idiomas. Verificar com `yarn --cwd packages/frontend test hero messages`.
- [ ] 2.3 Revisão `qa` da fatia 2. Verificar com `yarn --cwd packages/frontend test` e o veredito do `qa`.

## 3. Recursos e demo (executor: frontend)

- [x] 3.1 Testes primeiro: demo completa só por teclado, live region anuncia o card, `fetch`/`XMLHttpRequest` não chamados, nota "Demonstração com dados de exemplo" visível, CTA final para `/register`. Verificar com `yarn --cwd packages/frontend test features demo` (falha antes).
- [x] 3.2 Evoluir `features-section.tsx` para abas (`ui/tabs`) e criar a demo de 3 passos com `Input`, `Select`/`Tabs` e `ui/live-region.tsx`; `BlurFade` só aqui; reduced-motion sem animação; remover "Como funciona" de `page.tsx`. Verificar com `yarn --cwd packages/frontend test features demo minimal-ui-source`.
- [ ] 3.3 Revisão `qa` da fatia 3. Verificar com `yarn --cwd packages/frontend test` e o veredito do `qa`.

## 4. Lojas (executor: frontend)

- [x] 4.1 Testes primeiro: marquee pausa no foco e no hover, para sob reduced-motion, logos decorativos com `alt=""`. Verificar com `yarn --cwd packages/frontend test integrations marquee` (falha antes).
- [x] 4.2 Evoluir `integrations-section.tsx` com `magicui/marquee` (segundo e último módulo magicui da Landing). Verificar com `yarn --cwd packages/frontend test integrations minimal-ui-source`.
- [ ] 4.3 Revisão `qa` da fatia 4. Verificar com `yarn --cwd packages/frontend test` e o veredito do `qa`.

## 5. Planos (executor: frontend)

- [x] 5.1 Decidida (opção B, ver design.md). Bloqueio: registrar em `design.md` a decisão aberta (A dinâmica por `GET /payments/plans` ou B link para registro, padrão B) com a confirmação do responsável. Verificar com `grep -n "Decisão" openspec/changes/landing-conversao-apple/design.md` mostrando a escolha registrada.
- [x] 5.2 Testes primeiro: sem preço literal, CTA "Começar grátis" para `/register`; se A, estados de carga e erro sem `fetch` fora de `lib/api.ts`. Verificar com `yarn --cwd packages/frontend test plans` (falha antes).
- [x] 5.3 Criar `components/home/plans-section.tsx` e montá-la em `page.tsx` (total <= 7 seções). Verificar com `yarn --cwd packages/frontend test plans minimal-ui-source messages`.
- [ ] 5.4 Revisão `qa` da fatia 5. Verificar com `yarn --cwd packages/frontend test` e o veredito do `qa`.

## 6. FAQ e CTA final (executor: frontend)

- [x] 6.1 Testes primeiro: acordeão por teclado (`aria-expanded`, Home/End), FAQ sem promessa de envio em massa, CTA final igual ao do header. Verificar com `yarn --cwd packages/frontend test faq cta` (falha antes).
- [x] 6.2 Evoluir `faq-section.tsx` e `cta-section.tsx` com copy própria nos 7 idiomas. Verificar com `yarn --cwd packages/frontend test faq cta messages`.
- [ ] 6.3 Revisão `qa` da fatia 6. Verificar com `yarn --cwd packages/frontend test` e o veredito do `qa`.

## 7. Footer (executor: frontend)

- [x] 7.1 Testes primeiro: `footer` em colunas com `nav aria-label`, seletor de idioma com `aria-current`, links com alvo >= 44 px. Verificar com `yarn --cwd packages/frontend test site-footer` (falha antes).
- [x] 7.2 Evoluir `site-footer.tsx`. Verificar com `yarn --cwd packages/frontend test site-footer minimal-ui-source`.
- [ ] 7.3 Revisão `qa` da fatia 7. Verificar com `yarn --cwd packages/frontend test` e o veredito do `qa`.

## 8. Fechamento (executor: frontend)

- [x] 8.1 Varredura final de alegações e preços (cenários "Varredura de textos proibidos" e "Sem preço literal") e paridade i18n. Verificar com `yarn --cwd packages/frontend test messages minimal-ui-source`.
- [ ] 8.2 Verificar com `yarn --cwd packages/frontend type-check`, `yarn --cwd packages/frontend lint` e `yarn build`; Lighthouse mobile com acessibilidade >= 95, LCP < 2,5 s e CLS < 0,1 (via `verifier`).

## Workflow follow-up

Cada fatia passa pelo `qa` antes da próxima. No fim: `verifier` (type-check, test, build, browser em 320/768/1280 px,
teclado, reduced-motion, idiomas), `devops` analisa impacto no CI, `reviewer`, PR sem commit em `main`/`develop`, e
arquivar com `openspec archive` após a revisão. Issues relacionadas a acompanhar: #254, #253, #141, #144, #145 (sem
`Review` falso).
