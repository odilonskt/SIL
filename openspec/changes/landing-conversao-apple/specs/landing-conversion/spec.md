## ADDED Requirements

### Requirement: Landing limitada a 7 seções com CTA primário único
A Landing SHALL ter no máximo 7 seções (Hero com garantias, Recursos, Lojas, Planos, FAQ, CTA final) e SHALL usar um
único CTA primário "Começar grátis" apontando para `/register`, com o mesmo rótulo e destino no header, herói, planos e
CTA final. O teto de `src/app/minimal-ui-source.test.ts` SHALL permanecer inalterado.

#### Scenario: Guarda de minimalismo passa sem alteração
- **WHEN** roda `yarn --cwd packages/frontend test minimal-ui-source`
- **THEN** todos os testes passam e `git diff` não mostra mudança em `src/app/minimal-ui-source.test.ts`

#### Scenario: CTA consistente
- **WHEN** a Landing é renderizada em `pt`
- **THEN** todo link primário "Começar grátis" tem `href="/register"` e nenhum outro rótulo de CTA primário existe

### Requirement: Conteúdo sem alegações não comprovadas
A Landing SHALL NOT exibir avaliações, notas, depoimentos, logos de imprensa, "#1", nem JSON-LD `aggregateRating` ou
`Review`, e SHALL NOT prometer envio em massa nem resposta automática a comentários ou mensagens diretas. A copy SHALL
falar só de publicar e agendar por integração oficial, sinalizando limitações de API quando existirem.

#### Scenario: Varredura de textos proibidos
- **WHEN** um teste varre `messages/*.json` (namespace da Landing) e `components/home/*.tsx`
- **THEN** não há "avalia", "#1", "em massa", `aggregateRating` nem `"@type": "Review"`

### Requirement: Ofertas de exemplo rotuladas
Os cards de oferta do herói SHALL ser marcados com selo visível "Exemplo" e `aria-label` equivalente, SHALL vir de um
único arquivo `components/home/demo-offers.ts` e SHALL NOT conter marca, preço ou link de afiliado reais. Imagens SHALL
ser locais e servidas por `next/image`, sem base64 inline.

#### Scenario: Selo presente em cada card
- **WHEN** o herói é renderizado
- **THEN** cada card tem o texto "Exemplo" visível e `aria-label` que o contém

#### Scenario: Sem imagem inline
- **WHEN** um teste lê `components/home/*.tsx` e `demo-offers.ts`
- **THEN** não há `data:image` e as imagens usam `next/image`

### Requirement: Demo interativa estática de 3 passos
A aba "Publicação individual" SHALL oferecer uma demo de 3 passos sem rede: (1) campo com link de exemplo pré-preenchido,
(2) "Gerar anúncio" mostra o card pronto, (3) escolha de destino e horário seguida de CTA "Criar conta para publicar de
verdade" para `/register`. A nota "Demonstração com dados de exemplo" SHALL estar sempre visível, o resultado SHALL ser
anunciado por `ui/live-region.tsx` e a demo SHALL ser operável só por teclado.

#### Scenario: Fluxo completo por teclado
- **WHEN** um teste usa só `userEvent.tab`/`keyboard` para gerar o anúncio, escolher destino e horário
- **THEN** o card aparece, a live region anuncia o resultado e o CTA final tem `href="/register"`

#### Scenario: Nenhuma requisição de rede
- **WHEN** a demo é percorrida com `fetch` e `XMLHttpRequest` espiados
- **THEN** nenhum deles é chamado

### Requirement: Movimento respeita preferência reduzida
Animações SHALL usar só `magicui/blur-fade`, `magicui/marquee` e `motion`, com duração de 200 a 400 ms, e SHALL ser
desativadas sob `prefers-reduced-motion: reduce`. O marquee SHALL pausar no hover e no foco. A Landing SHALL importar no
máximo 2 módulos magicui e o herói SHALL NOT importar magicui.

#### Scenario: Reduced motion
- **WHEN** `prefers-reduced-motion: reduce` está ativo
- **THEN** o marquee não anima e as entradas aparecem sem transição

### Requirement: Acessibilidade WCAG 2.2 AA
A Landing SHALL ter landmarks (`header`, `nav` com `aria-label`, `main#conteudo-principal`, `footer`), skip link, foco
visível, alvos interativos de pelo menos 44 px, contraste de texto >= 4,5:1, imagens decorativas com `alt=""`,
`scroll-padding-top` igual à altura do header, seletor de idioma com `aria-current` e `lang` do `<html>` atualizado.
Abas e acordeão SHALL usar Radix (setas, Home/End, `aria-expanded`).

#### Scenario: Axe sem violações
- **WHEN** roda `yarn --cwd packages/frontend test a11y`
- **THEN** o teste axe da Landing (#256) passa sem violações em `pt` e `en`

#### Scenario: Troca de idioma
- **WHEN** o usuário escolhe outro idioma no seletor
- **THEN** o item ativo tem `aria-current` e `document.documentElement.lang` muda

### Requirement: i18n completo nos 7 idiomas
Toda chave nova da Landing SHALL existir em `pt`, `en`, `es`, `ja`, `ko`, `zh` e `ar` em `messages/*.json`.

#### Scenario: Paridade de chaves
- **WHEN** roda `yarn --cwd packages/frontend test messages`
- **THEN** nenhum idioma tem chave faltando em relação a `pt.json`

### Requirement: Planos sem preço hardcoded
O bloco de Planos SHALL NOT conter preço literal no código ou nas mensagens. O modo (dinâmico via `GET /payments/plans`
ou link de registro sem preço) segue a decisão registrada em `design.md` antes da fatia de planos.

#### Scenario: Sem preço literal
- **WHEN** um teste varre `components/home/*.tsx` e as mensagens da Landing
- **THEN** não há padrão `R$ \d` fora de `demo-offers.ts` e, lá, só com o selo "Exemplo"
