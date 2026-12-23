---
name: skeumorfismo-neomorfismo
description: Skeumorfismo e neomorfismo em UI/UX no SIL - quando usar cada um, receitas de sombra e relevo para tema claro e escuro, estados (hover, pressionado, foco, desabilitado) e os limites de acessibilidade. Usar ao criar ou revisar botão, card, campo, interruptor ou qualquer superfície com relevo, ou quando o pedido falar em skeumórfico, neumorfismo, neomorfismo, soft UI, 3D ou "parecer físico".
---

# Skeumorfismo e neomorfismo

Cores, espaço, raios e tempos continuam em `design-system-sil`. Aqui está só o relevo. Escrito de conhecimento geral
em 2026-12-23, sem consulta a fontes; os critérios WCAG citados estão em `a11y-docs`.

## O que é cada um

- **Skeumorfismo:** o elemento digital imita um objeto real para dizer como se usa (o botão tem volume e afunda, o
  campo é uma cavidade). No iOS dominou até o iOS 7 (2013), que foi para o plano.
- **Neomorfismo** ("new skeuomorphism", moda a partir de 2019/2020): a peça tem a **mesma cor do fundo** e parece
  moldada nele, com uma sombra clara de um lado e uma escura do outro.

## Qual usar no SIL

| Situação | Usar |
| --- | --- |
| Botão, campo, select, interruptor, controle segmentado | Skeumorfismo leve |
| Card de conteúdo | Elevação leve |
| Painel grande ou card de número, decorativo | Neomorfismo, se quiser o efeito |
| Ghost, link, texto corrido, tabela, lista longa | Plano |
| Ação destrutiva, erro, estado ligado/desligado | Nunca só relevo: cor + texto ou ícone |

Sem textura de couro, papel ou madeira, sem imagem para fazer relevo, sem dependência nova.

## Regras comuns

- Uma única fonte de luz, **de cima**, em toda a tela. Sombra vertical também funciona em árabe (RTL).
- Levantado = pode ser acionado; afundado = recebe entrada ou está pressionado. Não inverter.
- Relevo é reforço, nunca a única pista: texto, ícone, borda ou cor dizem o mesmo.
- Desabilitado perde o relevo e a força da cor.
- Poucos níveis (cavidade, plano, levantado, flutuante). Se tudo salta, nada salta.

## Receitas

Skeumorfismo leve, botão:

```css
box-shadow: inset 0 1px 0 rgb(255 255 255 / .3), 0 2px 0 rgb(0 0 0 / .22), 0 3px 8px rgb(0 0 0 / .12);
/* :active */
transform: translateY(1px);
box-shadow: inset 0 1px 3px rgb(0 0 0 / .3);
```

Campo (cavidade): `box-shadow: inset 0 1px 3px rgb(0 0 0 / .12);` mantendo a borda atual.

Neomorfismo (fundo e peça com o mesmo `--neu-bg`):

| Token | Claro | Escuro |
| --- | --- | --- |
| `--neu-bg` | `#e8ecef` | `#1e2124` |
| `--neu-luz` | `#ffffff` | `#2a2e33` |
| `--neu-sombra` | `#c5ccd3` | `#121416` |

```css
box-shadow: -6px -6px 12px var(--neu-luz), 6px 6px 12px var(--neu-sombra);
/* afundado */
box-shadow: inset 4px 4px 8px var(--neu-sombra), inset -4px -4px 8px var(--neu-luz);
```

No escuro, sombra preta quase some: quem mostra o volume é a linha clara no topo e a superfície um pouco mais clara.

## Acessibilidade (não negociar)

- Neomorfismo tem contraste perto de 1:1 entre peça e fundo. Campo, interruptor, seleção e qualquer estado precisam
  de borda ou marca com **3:1** (WCAG 1.4.11).
- Texto segue 4,5:1 (3:1 se grande), em cima de degradê inclusive.
- Foco sempre visível. `box-shadow` escrito à mão apaga o `ring` do Tailwind (que também é `box-shadow`): use os
  utilitários `shadow-*` junto com `ring-*`, ou `outline` para o foco.
- Em `forced-colors` o navegador remove `box-shadow`: deixe uma borda (pode ser transparente) para o contorno voltar.
- Movimento reduzido: sem `translate` ao pressionar; a troca de sombra basta. Transição de 150 ms.
- Alvo de toque de 44 px.

## Antes de entregar

1. Ver claro e escuro, hover, pressionado, foco por teclado e desabilitado.
2. Semicerrar os olhos ou tirar a cor: ainda dá para saber o que é clicável?
3. Testar `forced-colors` no DevTools e largura de 320 px.
4. Listas com muitas sombras: rolar num celular fraco.

## No código

- Tokens: `--raised-shadow`, `--pressed-shadow`, `--well-shadow`, `--card-shadow` (claro e escuro) em
  `src/app/globals.css` e `shadow-*` em `design-system/tokens.json`. Classes: `shadow-raised`, `shadow-pressed`,
  `shadow-well`, `shadow-card`, registradas no `tailwind-merge` em `src/lib/utils.ts`.
- Primitivos: `button` (ghost e link planos), `input`, `select`, `tabs` (trilho rebaixado, aba ativa levantada),
  `checkbox`. Card, textarea, select e input feitos à mão: regra `:where(...)` em `@layer components` (precisam de `.border`).
- Diferente das receitas acima: os valores são os dos tokens (mais camadas, escuro mais forte); em `forced-colors` o
  botão ganha `forced-colors:border` (não há borda transparente fora dele); o foco usa `outline-hidden` + `ring-*`.
- Neomorfismo: classe `neu-panel` (`globals.css`), tokens `--neu-bg` (= `--background`), `--neu-luz`, `--neu-sombra`,
  `--neu-aresta` e `shadow-neu` em `tokens.json`. Usada nos cards de número (visão geral, automações, clientes), nos
  passos, problema/solução, abas de recursos e CTA da landing. Sombra só vertical (luz de
  cima, igual em RTL), diferente da receita diagonal; as cores seguem o `--background` do SIL, não as da tabela. O card
  de cliques continua preenchido. Não há primitivo de interruptor.
