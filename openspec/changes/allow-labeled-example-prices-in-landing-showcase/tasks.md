Regra de todos os grupos: o `frontend` implementa e termina com `READY FOR QA`. Node pelo PowerShell/Windows, não pelo WSL.
Testes antes do código. Não alterar a expressão `FORBIDDEN_CLAIMS` de `src/i18n/messages.test.ts` nem
`src/app/minimal-ui-source.test.ts`. Não reverter as edições não commitadas de outras frentes nos mesmos arquivos.

## 1. Testes primeiro (executor: frontend)

- [ ] 1.1 Em `src/components/products/offer-showcase-card.test.tsx`: remover a asserção `not.toMatch(/R\$|US\$/)` do primeiro teste e cobrir os cenários da spec: selo "Exemplo" e aviso dentro do `article` (visíveis) e `aria-label` com "Exemplo"; cópia `decorative` com selo e aviso; bloco de preço igual ao `Intl.NumberFormat` aplicado aos números (valor riscado em `<del>` com texto acessível "Valor original", atual, Pix, "{n}x de {valor}", "-{pct}%"); coerência numérica de todas as ofertas; faixas de vendas e de chance sem dígito nem "%"; varredura de alegações sem o ramo de moeda; link curto em texto fora de `a` casando `\.(exemplo|example)/`, único `a` com `href="/register"`; imagens locais; `dir="ltr"`/`<bdi>` em `ar`; oferta com `isExample: false` (80, 100, `BRL`) sem selo nem aviso, com "-20%" e sem os blocos exclusivos de exemplo, e oferta real sem preço original (sem riscado nem percentual); fonte do card e `showcase-offers.ts` sem `R$\s*\d`/`US$\s*\d`. Ajustar os testes que leem `groupDiscountPct`. Verificar com `yarn --cwd packages/frontend test offer-showcase-card` (falha antes).
- [ ] 1.2 Em `src/i18n/messages.test.ts`, só acrescentar: as chaves novas de `Showcase` (aviso, rótulos de Pix, parcelas, valor original, valor atual, chance de venda e suas faixas, link curto) existem com texto não vazio nos 7 idiomas. Em `src/components/home/hero-section.test.tsx`: todo texto do herói que casa `R\$\s*\d` está dentro de um `article` de oferta de exemplo. Verificar com `yarn --cwd packages/frontend test messages hero-section` (falha antes).

## 2. Dados e card (executor: frontend)

- [ ] 2.1 Em `src/components/home/showcase-offers.ts`: acrescentar `isExample: true`, `originalPrice`, `price`, `pixPrice`, `installments` (todos `number`), `saleChance` (`low|mid|high`) e `shortLink` (domínio `.example` ou `.exemplo`, sem concorrente); remover `groupDiscountPct` (desconto vira derivado). Nenhum texto formatado nem `R$`. Verificar com `yarn --cwd packages/frontend test offer-showcase-card` e `yarn --cwd packages/frontend type-check`.
- [ ] 2.2 Em `src/components/products/offer-showcase-card.tsx`: bloco de preço com `Intl.NumberFormat` por `useLocale()` (reusar o padrão de `formatPlanPrice`, com moeda como parâmetro), `<del>` com texto acessível, valores e link curto isolados da direção (`dir="ltr"`/`<bdi>`), link curto como texto, selo e aviso condicionados a `isExample`, ramo de oferta real só com preço, original e moeda das props. Só tokens semânticos (`bg-card`, `text-muted-foreground`...). Ajustar `components/products/products-list.tsx` se o tipo mudar. Verificar com `yarn --cwd packages/frontend test offer-showcase-card hero-section minimal-ui-source`.

## 3. Mensagens nos 7 idiomas (executor: frontend)

- [ ] 3.1 Acrescentar as chaves novas ao namespace `Showcase` de `messages/{pt,en,es,ja,ko,zh,ar}.json` (pt: "Valores ilustrativos, não são ofertas reais"; faixas "Baixa/Média/Alta"), sem `R$`/`US$` seguido de dígito e sem "avalia", "#1", "review"; parcelas e valores entram como placeholders (`{n}`, `{valor}`). Remover `groupBadge`/chaves que ficarem sem uso só se nada mais as ler. Verificar com `yarn --cwd packages/frontend test messages hero-section offer-showcase-card`.

## 4. Fechamento (executor: frontend)

- [ ] 4.1 Rodar os guardas e confirmar que nada proibido foi relaxado. Verificar com `yarn --cwd packages/frontend test offer-showcase-card messages minimal-ui-source` (verde) e `git diff -- packages/frontend/src/app/minimal-ui-source.test.ts` (sem saída, desconsiderando edições de outras frentes) e `git diff -U0 -- packages/frontend/src/i18n/messages.test.ts | grep FORBIDDEN_CLAIMS` (nenhuma linha removida ou alterada da expressão).
- [ ] 4.2 Axe da Landing e tipos. Verificar com `yarn --cwd packages/frontend test a11y`, `yarn --cwd packages/frontend type-check` e `yarn --cwd packages/frontend lint` (sem autofix).
- [ ] 4.3 Conferência no navegador via `verifier` em 320/768/1280 px, `pt` e `ar`: selo e aviso visíveis em todos os cards, valores sem quebra de direção em `ar`, sem texto cortado. Verificar com o relatório do `verifier`.

## Workflow follow-up

`qa` revisa (selo e aviso em cada card, nenhuma moeda fora do card, faixas sem número, link curto não clicável, `ar`, teclado,
axe), abre `[qa]` por defeito e não corrige código de produto. `devops` analisa impacto no CI (esperado: nenhum). Depois da
revisão, arquivar com `openspec archive` (a capability `landing-conversion` nasce no arquivamento de
`landing-conversao-apple`; a ordem entre os dois não importa porque os requisitos são `ADDED` com nomes distintos). Sem commit
em `main`/`develop`. Coordenar com #288/#289 (`add-home-featured-offers`): o ramo `isExample: false` é o contrato para ofertas
reais; `OfferShowcaseCard` e a página de produtos continuam fora do escopo daquela change.
