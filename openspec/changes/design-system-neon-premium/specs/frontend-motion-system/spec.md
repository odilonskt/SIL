## ADDED Requirements

### Requirement: Valores de movimento centralizados
`src/lib/motion.ts` SHALL exportar as durações (`fast` 0,15 s, `base` 0,2 s, `slow` 0,4 s), o passo de stagger (0,06 s), o
limite de itens com stagger (6) e os deslocamentos máximos (2 px na microinteração, 16 px na entrada e na revelação, 24 px
no parallax). Componentes SHALL usar essas constantes, sem durações ou deslocamentos soltos. Só `transform` e `opacity`
SHALL ser animados.

#### Scenario: Sem duração solta
- **WHEN** se executa `rg -n "duration: *[0-9]"` nos arquivos criados ou alterados por esta change (fora de `lib/motion.ts` e testes)
- **THEN** a saída é vazia (as durações vêm de `MOTION_DURATION`)

### Requirement: Movimento reduzido é obrigatório
Toda animação nova (entrada, revelação na rolagem, parallax, stagger, microinteração, ícone animado) SHALL ficar estática
quando `prefers-reduced-motion: reduce` estiver ativo, lida por `useMotionPreferences()` ou pela variante CSS
`motion-reduce:`. O resultado final SHALL ser idêntico ao animado.

#### Scenario: Primitivas com movimento reduzido
- **WHEN** `yarn --cwd packages/frontend test motion` renderiza `Reveal`, `Stagger` e `Parallax` com `useReducedMotion` simulado como `true`
- **THEN** o conteúdo está visível, sem `transform` nem `opacity` diferente de 1, e nenhum listener de rolagem é registrado

#### Scenario: Microinteração com movimento reduzido
- **WHEN** um cartão de produto recebe hover com "reduzir movimento" ativo no sistema
- **THEN** só a cor e a sombra mudam, sem `translate` nem `scale`

### Requirement: Conteúdo nunca escondido no servidor
`Reveal` e `Stagger` SHALL renderizar o conteúdo visível no HTML do servidor e SHALL esconder, depois de hidratar, só o
que estiver abaixo da janela (mesma regra do `BlurFade`). O elemento LCP de cada página SHALL NOT começar com
`opacity: 0`.

#### Scenario: HTML do servidor
- **WHEN** se executa `curl -s http://localhost:3000/ | grep -c 'opacity:0'`
- **THEN** o resultado é `0`

### Requirement: Revelação, stagger e parallax limitados
A revelação na rolagem SHALL acontecer uma única vez por elemento. O stagger SHALL atrasar no máximo 6 itens por grupo e
SHALL NOT rodar ao filtrar, ordenar ou paginar. O parallax SHALL atuar só em camada decorativa com `aria-hidden="true"`,
SHALL ficar desligado abaixo de 768 px e em ponteiro grosseiro, e SHALL deslocar no máximo 24 px. Cada viewport SHALL ter
no máximo um efeito contínuo visível.

#### Scenario: Lista filtrada não reanima
- **WHEN** o usuário muda o filtro em `/products`
- **THEN** os novos cartões aparecem sem animação de entrada

#### Scenario: Parallax no celular
- **WHEN** a Home abre a 390 px de largura ou com ponteiro grosseiro
- **THEN** a camada decorativa não se move com a rolagem

### Requirement: Microinterações sem perder foco
Hover, foco e clique em controles SHALL ter feedback em até 150 ms. O anel de foco SHALL continuar visível (≥ 3:1) e SHALL
NOT ser animado nem escondido por transformações. Ícones animados SHALL usar `AnimatedIcon` (`lucide-react` + `motion`).
Nenhuma dependência nova SHALL ser adicionada sem decisão humana.

#### Scenario: Sem pacote novo
- **WHEN** a change é concluída
- **THEN** `packages/frontend/package.json` e `yarn.lock` não foram alterados por ela
