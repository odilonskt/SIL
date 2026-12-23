# Botões e grade

As medidas e cores de `SKILL.md` valem. Textos de blog, não oficiais, colados pelo dono e lidos em 2026-12-23:
"Botões em UI Design" (Willian Matiola, Product Oversee, 2018-01-15) e "Uma breve explicação sobre: espaço, grades
e layouts" (Emily Samonek, UX Collective BR, 2022-11-02).

## Botões

- Uma ação principal por tela; o secundário não pode parecer desabilitado (cinza cheio confunde os dois).
- Botão só com borda (ghost) serve de secundário, nunca de ação principal, e não vai sobre foto sem contraste.
- O texto diz a ação ("Baixar", "Conectar canal"), nunca "Clique aqui".
- Estados: normal, hover, pressionado, foco, desabilitado e em andamento (não deixa clicar duas vezes).
- Alvo de toque de 44 px no SIL.

Descartado do artigo: "foco não costuma ser muito utilizado" (foco visível é obrigatório, ver `a11y-docs`) e o
mínimo de 34 px.

## Grade e layout

- Colunas, calhas e margens em múltiplos da base 8; começar pelos componentes simples e subir para a tela.
- Conteúdo que não encolhe (tabela, gráfico) rola no próprio contêiner, sem rolar a página (`ui-responsivo-docs`).
