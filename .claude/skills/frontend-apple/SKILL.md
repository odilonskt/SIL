---
name: frontend-apple
description: Como construir telas do SIL com o conceito de UI e UX da Apple (clareza, deferência, profundidade) em React e Tailwind - hierarquia por tamanho e peso, lista agrupada, bottom sheet, controle segmentado, resposta imediata ao toque, movimento com causa e efeito, modo escuro e acessibilidade. Usar ao criar ou revisar qualquer tela, card, lista, modal, menu ou animação do frontend. Os valores exatos (cores, espaço, raios, tempos) ficam em design-system-sil; aqui está o raciocínio e o padrão de cada componente.
---

# frontend-apple (o conceito Apple aplicado ao front do SIL)

Valores e tokens: `design-system-sil`. Esta skill diz **como pensar e montar**. Inspira-se nas Human Interface Guidelines da Apple; nunca copie arte, ícone (SF Symbols tem licença), texto ou marca da Apple, e não sugira vínculo com ela.

## Os três princípios, como regra de código

1. **Clareza.** Hierarquia por tamanho e peso, não por cor. Uma ação principal por tela (`bg-primary`). Número grande no estilo `stat`, rótulo pequeno em `text-muted-foreground`. Texto curto; o estado sempre em palavra (Badge com ponto).
2. **Deferência.** O conteúdo é o protagonista; a interface recua. Card em repouso: borda de 1 px, sem sombra, sem moldura dentro de moldura. Sem gradiente decorativo. Nada de neon fora da ação principal.
3. **Profundidade.** Camadas nítidas: página, card, diálogo/sheet. Só o que flutua tem `shadow-layer`. O movimento mostra de onde veio e para onde vai (sheet sobe da borda, página entra com fade e 6 px).

## Padrões de componente

| Padrão | Como montar aqui |
|---|---|
| Título grande | `h1` com `text-3xl font-semibold tracking-tight` (peso máximo 600 e sem valor arbitrário, regra do teste de minimalismo), subtítulo `text-sm text-muted-foreground` com `mt-2` |
| Lista agrupada | Um `Card` e linhas `divide-y` dentro, cada linha com rótulo à esquerda, valor e `ChevronRight` à direita (`rtl:-scale-x-100`); a linha inteira é o alvo e muda de fundo em 150 ms (histórico de pagamentos) |
| Sheet | `Dialog` vira bottom sheet abaixo de `sm`, centralizado a partir de `sm`; um por vez; ação destrutiva por último |
| Controle segmentado | `Tabs` com trilho `bg-muted` e aba ativa `bg-background` |
| Interruptor | `Switch`; muda na hora, sem botão Salvar quando o efeito é imediato |
| Barra lateral | item atual em tinta (`bg-foreground text-background`), grupos com título curto |
| Botão | um cheio (primário), o resto contorno ou fantasma; verbo + objeto |
| Alerta | `RuleBlock`/`Alert` com a regra e o "quando tenta de novo"; modal só para decisão |

## Resposta e movimento

- Toda ação responde em até 150 ms: cor, 1 px de descida ao pressionar (sem escala, o teste de botão proíbe), indicador local no botão.
- Curva `ease-out`; para entradas suaves use `--ease-out-soft`. Tempos: 150, 200, 400 ms. Um efeito por tela, sem loop (exceção: skeleton).
- Skeleton com o formato do conteúdo, pulso e brilho que varre; ao chegar o dado, fade de 200 ms. Nada de spinner de tela inteira.
- `motion-reduce:` em tudo que se move: troca instantânea.

## Texto, toque e acessibilidade

- Pilha do sistema com SF Pro primeiro; `tabular-nums` em valores e datas; `text-balance` em título.
- Alvo de toque confortável (`pointer-coarse:h-11`), foco visível de 3 px, contraste 4,5:1 (texto) e 3:1 (controle) nos dois temas, `start`/`end` em vez de `left`/`right`.
- Modo escuro não inverte: cada token tem o seu valor escuro; camada mais alta é mais clara.

## Antes de entregar

Quatro estados da tela (carregando, vazio, erro, dados); uma ação principal; nenhuma sombra em repouso; `motion-reduce` conferido; 320, 390, 768, 1024 e 1440 px, claro, escuro e RTL.

## Não verificado

As páginas da HIG (layout, typography, accessibility, motion, materials, sheets, sidebars, buttons, color) carregam por JavaScript e não foram lidas nesta sessão (2026-12-01), nem pelo agente de leitura nem pelo navegador. Os três princípios e os padrões acima vêm do conceito geral da HIG e do design system do SIL. Valores numéricos da HIG, como o alvo mínimo de toque, não foram conferidos na fonte: confirme em https://developer.apple.com/design/human-interface-guidelines antes de citar um número como regra da Apple.
