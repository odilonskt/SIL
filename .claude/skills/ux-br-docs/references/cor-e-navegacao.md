# Cor na interface (para orientar o usuário)

Fonte: https://www.qed42.com/insights/an-understanding-of-colors-for-ui-design (Priyanka Jeph, QED42;
"Last update on June 24, 2020"). Lido em 2026-12-23. **Artigo de blog, não é fonte oficial**: onde divergir de
`design-system-sil` ou de `a11y-docs` (WCAG), valem elas.

## Adotado

- Cor tem propósito: vermelho, verde e amarelo seguem o significado convencional (erro, sucesso, atenção).
- Nunca só cor: estado e erro levam também texto, ícone, traço ou padrão (há usuários daltônicos).
- Poucas cores. Detalhe pequeno fica em neutro (preto, branco, cinza).
- Proporção 60/30/10 (dominante, apoio, destaque) como referência. No SIL: base neutra, apoio `muted`, e o verde
  neon só na única ação principal da tela (mais restrito que 10%).
- Significado de cor muda com a cultura: o SIL tem 7 idiomas, então a palavra acompanha a cor.
- Testar com simulador de daltonismo (o artigo cita Color Oracle e o filtro da Toptal; links não conferidos).

## Não adotado

- Paleta por gênero (estudo de 2011): dado antigo e estereotipado.
- "90 segundos" e "62% a 90% do julgamento é cor": atribuído a terceiro, não conferido. Não citar em tela.
- "6:3:1 é a proporção áurea": não é.
- Azul como cor padrão: a marca do SIL já define a cor.

## Psicologia das cores

Fonte: "A Psicologia das cores e sua relação com o UX Design", Bruna Noronha, UX Collective BR, 2020-07-21
(https://brasil.uxdesign.cc/a-psicologia-das-cores-e-sua-rela%C3%A7%C3%A3o-com-o-ux-design-af02460639cd),
colado pelo dono e lido em 2026-12-23. Também é blog.

- Adotado: o sentido da cor depende de cultura, contexto e combinação, e pode mudar com o tempo. Não presumir
  que o público lê a cor como a equipe; a palavra sempre acompanha.
- Só referência, sem comprovação no artigo: vermelho alerta, amarelo otimismo, azul confiança, verde saúde e
  riqueza. Não serve para justificar troca de token nem para frase de venda ("cor que faz comprar").

## Fora do artigo

Contraste mínimo, modo escuro, foco, hover, desabilitado e tokens: ver `a11y-docs` e `design-system-sil`.

## Não lido

"64 jargões do mundo de UX design" (brasil.uxdesign.cc): o site recusou o acesso automático (HTTP 403).
