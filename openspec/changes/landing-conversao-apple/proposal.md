## Why

A Landing atual (`packages/frontend/src/app/page.tsx`, seções em `components/home/*`) não conduz o visitante a uma ação
única: o herói não mostra o produto em uso, não há demonstração do fluxo (link -> anúncio -> agendamento) e o bloco de
planos não existe. Quem chega e não entende em segundos o que a ferramenta faz não se cadastra. Queremos a estrutura e o
fluxo de conversão de uma landing de referência (header fixo, herói com mock de ofertas, garantias, recursos em abas,
marquee de lojas, planos, FAQ, CTA final, footer), com visual sóbrio e acessível, sem copiar marca nem texto de ninguém
e sem alegações que não conseguimos provar.

## What Changes

- Landing com no máximo 7 seções: Hero (com barra de garantias) -> Recursos (abas) -> Lojas (marquee) -> Planos -> FAQ ->
  CTA final, mais header e footer. O teto de `src/app/minimal-ui-source.test.ts` não muda; "Como funciona" sai da página
  ou é absorvida por Recursos.
- Hero com cards de oferta empilhados de exemplo, todos marcados "Exemplo" (selo visível e `aria-label`), com dados
  fictícios em `components/home/demo-offers.ts` e imagens locais via `next/image`.
- Aba "Publicação individual" de Recursos com demo interativa estática de 3 passos (link de exemplo -> "Gerar anúncio" ->
  destino e horário -> CTA para `/register`). Sem rede, sem backend, nota "Demonstração com dados de exemplo" sempre
  visível, resultado anunciado por `ui/live-region.tsx`.
- CTA primário único "Começar grátis" para `/register` (mesmo rótulo e destino em header, herói, planos e final).
- Movimento com `magicui/blur-fade` e `magicui/marquee` (os 2 módulos permitidos) e `motion`, sempre atrás de
  `prefers-reduced-motion`. Marquee pausa no hover/foco.
- Acessibilidade WCAG 2.2 AA: landmarks, skip link, foco visível, alvos de 44 px, contraste >= 4,5:1, `scroll-padding-top`
  igual à altura do header, seletor de idioma com `aria-current` e `lang` do `<html>`.
- i18n: novas chaves nos 7 idiomas (pt, en, es, ja, ko, zh, ar) com paridade de chaves.
- Inclui a #256 (teste axe automatizado) já na primeira fatia.
- Fora de escopo: avaliações, depoimentos, `aggregateRating`/`Review` em JSON-LD, faixa de imprensa, "#1 no Brasil",
  promessa de envio em massa ou resposta automática a comentários/DMs, CSS crítico inline, tracker novo de terceiros,
  mudança no teto da guarda de minimalismo, alteração de backend. Eventos de clique e scroll: o repo não tem mecanismo
  de analytics em `src/lib/` (verificado), então ficam fora até existir um.

## Capabilities

### New Capabilities
- `landing-conversion`: estrutura, conteúdo honesto, demo estática, conversão, acessibilidade e i18n da Landing.

### Modified Capabilities
<!-- nenhuma: `frontend-accessible-motion` já cobre movimento; a Landing o cumpre sem alterá-lo. -->

## Impact

- Código: `packages/frontend/src/app/{page.tsx,layout.tsx,globals.css}`, `components/home/*` (evoluir hero, features,
  integrations, faq, cta, site-header, site-footer; novos `plans-section.tsx`, `demo-offers.ts`, demo), `messages/*.json`.
- Testes: teste axe da Landing (#256; já existem `src/test-utils/axe.tsx` e `screens.a11y.test.tsx`, estender), testes
  dos componentes e da demo; `minimal-ui-source.test.ts` só é lido.
- Sem migração, sem env nova, sem dependência nova (`axe-core`, `motion`, shadcn e magicui já presentes).
- Coordenação: a change `a11y-forms-live-regions-axe` (tarefa 4.1) também prevê axe da landing; a primeira a rodar cria,
  a outra reaproveita.
