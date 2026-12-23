# Tipografia: o porquê da escala do SIL

A escala, os pesos (400, 500, 600) e a fonte do sistema estão em `SKILL.md` e valem. Aqui está o apoio de dois
artigos de blog (não são fonte oficial), colados pelo dono e lidos em 2026-12-23:

- "Escala tipográfica na prática", Mayara Pillegi e Paulo Santos, UX Collective BR, 2025-07-31
  (https://brasil.uxdesign.cc/escala-tipogr%C3%A1fica-na-pr%C3%A1tica-1eb81cdee96f)
- "Você sabe usar tipografia em UI Design?", Diogo Kpelo, UI Lab, 2017-02-12
  (https://medium.com/ui-lab-school/voc%C3%AA-sabe-usar-tipografia-em-ui-design-9ce4ccdbab43)

## Adotado

- Corpo 16 px; projetar primeiro no celular. A escala curta de celular do artigo (32, 24, 20, 16, 14, 12) já é a do SIL.
- Poucos níveis; só criar variação por tela quando o teste mostrar que precisa.
- Tamanho em `rem`, para respeitar o tamanho de fonte que o usuário escolheu.
- Entrelinha perto de 1,5 no corpo e perto de 1,2 em título grande.
- Linha de texto corrido com 45 a 75 caracteres (`max-w-prose`).
- Alinhar texto corrido no início (`text-start`); centralizar só trecho curto. Não justificar.
- Hierarquia por tamanho, peso e espaço; nunca só por cor.
- Título grande pode apertar o espaçamento entre letras (`tracking-tight`).

## Não adotado, por estar errado ou não servir aqui

- "No celular o texto pode começar em 12 px": 12 px fica só para legenda. Campo com menos de 16 px faz o iOS dar zoom.
- "A WCAG indica entrelinha de até 1,5": é o contrário. O critério 1.4.12 pede que nada quebre quando o usuário
  aumenta a entrelinha para 1,5.
- "rem escala conforme a tela": rem segue a fonte raiz (preferência do usuário), não a largura da tela.
- "12 px é o mínimo acessível": a WCAG não fixa tamanho mínimo de fonte.
- Proporção áurea como escala (68, 42, 26 px): grande demais para as telas do app.
- Combinar duas ou três fontes: o SIL usa uma pilha só.
