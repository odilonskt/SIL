# Design system e tendências

Textos de blog, não oficiais, colados pelo dono e lidos em 2026-12-23. As regras do SIL em `SKILL.md` valem.

## O que é um design system ("Entendendo Design Systems", Vanessa Serradas, UX Collective BR, 2018-10-03)

- É o conjunto vivo de princípios, componentes, documentação e código; guia de estilo e biblioteca de padrões são
  partes dele. Fica desatualizado se não mudar junto com o produto.
- No SIL: tokens, componentes, texto (tom e microcopy) e movimento mudam no mesmo PR que muda a tela.

## Tendências ("New UX/UI Trends", Punit Chawla, Muzli, 2026-07-30)

Lista de moda, sem dado de usabilidade. **Não adotar sem o dono pedir:**

- Carrossel 3D, galeria infinita, shaders, mascote animado: contra um efeito por tela, sem loop, e pesam no celular.
- Navegação flutuante de vidro: contraste varia com o fundo; se um dia entrar, medir contraste (`a11y-docs`).

Vale lembrar: dobrável e tablet existem, então testar também larguras intermediárias (768 e 1024 px).
