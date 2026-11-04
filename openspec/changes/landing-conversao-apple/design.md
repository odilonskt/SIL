## Context

O teto da guarda `minimal-ui-source.test.ts` já vale para a Landing: máx. 7 seções, 2 módulos magicui, 6 tamanhos
`text-*`, sem gradiente, sem cor com número, sem hex, sem `shadow-md+`, sem `backdrop-blur`, sem `hover:scale`, sem
`font-bold+`, sem valor arbitrário `text-[`, e o herói não importa magicui. A guarda varre `app/page.tsx` e
`components/home/*.tsx`. O visual "Apple" tem de caber nisso, usando só tokens semânticos.

## Decisões

- Teto da guarda não muda. O "header com blur" da referência fica fora: `backdrop-blur` é proibido na Landing; o header
  usa `bg-background` sólido com borda inferior. Se o produto quiser blur, é outra change que altere a guarda e o spec
  `site-minimalist-design`, não esta.
- Animação de entrada (`blur-fade`) fica fora do `hero-section.tsx` (a guarda proíbe magicui no herói); entra em Recursos,
  Planos e FAQ. O herói anima só com `motion` e `motion-safe:`.
- Demo estática: nenhum `fetch`, nenhum campo que valide link alheio. Isso evita SSRF e coleta de dados.

## Decisão aberta: planos dinâmicos ou link para registro

Fato verificado: `GET /payments/plans` já é `@Public()` (`payments.controller.ts`) e devolve planos ativos
(`PaymentsService.listPlans`). Não é preciso criar endpoint.

- Opção A (dinâmica): a Landing busca `/payments/plans` por `lib/api.ts` e mostra "a partir de" com o menor preço.
  Prós: valor sempre correto. Contras: dependência de rede na Landing (LCP/CLS, estado de erro), rota pública sob rate
  limit, o schema de resposta vira contrato da Landing, e é preciso conferir se o limite exibido bate com
  `PlanAccessService`.
- Opção B (estática): o bloco mostra os recursos por nível sem preço, com "Ver planos" levando a `/register`. Prós: sem
  rede, sem preço desatualizado. Contras: menos conversão por falta de preço.
- Regra comum: nunca hardcodar preço (ex.: "R$ 49,90").
- **Decisão (usuário): opção B.** Bloco "Comece grátis" sem preço, link para `/register` com o rótulo `Nav.ctaPrimary`; nenhum valor, plano ou "a partir de" no código ou no i18n e sem chamada ao backend. O plano FREE existe (`prisma/seed.ts`), então "grátis" é fato do produto. Planos entram como seção própria (total: 6 seções).
- Padrão anterior à confirmação: B. A fatia "Planos" só começa depois de o responsável escolher; a escolha não afeta as
  outras fatias. Registrar a decisão aqui antes de implementar.

## Riscos

- Marca e copy de terceiros: seguimos só a estrutura; copy própria e marca SIL.
- Alegação falsa: cards de exemplo sem preço, marca ou link de afiliado reais, sempre rotulados "Exemplo".
- Contraste de texto verde sobre fundo claro e de `text-muted-foreground` sobre superfícies de cor: conferir com axe e
  `scripts/a11y-audit.js`.
- Tradução: es, ja, ko, zh e ar são escritas pelo agente e ficam sinalizadas para revisão nativa.

## Fechamento (#271)

- Removidos `benefits-section`, `getting-started-section`, `stats-section` e `testimonials-section` (sem uso) e os namespaces `Benefits`, `Stats`, `GettingStarted` e `Testimonials` dos 7 `messages/*.json`. `integration-flow-diagram` fica (usado por `affiliate-links-list`).
- `Nav.howItWorks` renomeada para `Nav.features` nos 7 idiomas e em `site-header.tsx`, sem mudar valores.
- `messages.test.ts` agora exige paridade do arquivo inteiro com `pt.json`; a varredura de alegações cobre equivalentes em es/en (envío masivo, bulk, reseña, review), permitindo só a negação do FAQ.
