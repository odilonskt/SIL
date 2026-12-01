# Critérios WCAG 2.2 (nível como a página traz)

Fontes: https://www.w3.org/TR/WCAG22/ e https://www.w3.org/WAI/WCAG22/quickref/

| Critério | Nível | O que a fonte diz |
|---|---|---|
| 1.1.1 Non-text Content | A | Todo conteúdo não textual apresentado tem alternativa em texto que serve ao mesmo propósito (há exceções, ex.: decorativo). |
| 1.3.1 Info and Relationships | A | Estrutura e relações passadas visualmente são "programmatically determined or are available in text". |
| 1.4.3 Contrast (Minimum) | AA | Texto e imagem de texto: razão de pelo menos 4.5:1. Texto grande: pelo menos 3:1 (grande = 18pt, ou 14pt em negrito). Exceções: Large Text, Incidental, Logotypes. |
| 1.4.4 Resize Text | AA | Texto (exceto legendas e imagens de texto) redimensionável até 200 por cento sem perda de conteúdo ou função. |
| 1.4.10 Reflow | AA | Sem perda de informação/função e sem rolagem em duas dimensões: largura equivalente a 320 CSS pixels (rolagem vertical) e altura de 256 CSS pixels (rolagem horizontal). Isento: conteúdo que exige layout bidimensional (mapas, vídeo, jogos). |
| 1.4.11 Non-text Contrast | AA | Informação visual para identificar componentes de UI e estados, e partes de gráficos necessárias: pelo menos 3:1 contra as cores adjacentes. |
| 2.1.1 Keyboard | A | Toda funcionalidade operável por interface de teclado, sem exigir tempos específicos por tecla. Exceção: entrada que depende do trajeto. |
| 2.1.2 No Keyboard Trap | A | Se o foco entra num componente, sai usando só o teclado; se precisar de método não padrão, o usuário é avisado. |
| 2.3.3 Animation from Interactions | AAA (fora do alvo A/AA) | Animação de movimento disparada por interação pode ser desativada, salvo se essencial. |
| 2.4.3 Focus Order | A | Componentes focáveis recebem foco numa ordem que preserva significado e operabilidade. |
| 2.4.7 Focus Visible | AA | Interface operável por teclado tem um modo em que o indicador de foco é visível. |
| 2.4.11 Focus Not Obscured (Minimum) | AA (novo no 2.2) | O componente focado não fica inteiramente oculto por conteúdo criado pelo autor. |
| 2.5.3 Label in Name | A | Para componentes com rótulo, o nome acessível contém o texto apresentado visualmente. |
| 2.5.8 Target Size (Minimum) | AA | Alvo de ponteiro com pelo menos 24 por 24 CSS pixels, exceto: Spacing, Equivalent, Inline, User Agent Control, Essential. |
| 3.1.1 Language of Page | A | O idioma padrão de cada página pode ser determinado programaticamente. |
| 3.1.2 Language of Parts | AA | O idioma de cada trecho pode ser determinado programaticamente. Exceções: nomes próprios, termos técnicos, palavras de idioma indeterminado, vernáculo. |
| 4.1.2 Name, Role, Value | A | Em todo componente de UI, nome e papel são determináveis; estados, propriedades e valores definíveis pelo usuário podem ser definidos programaticamente; mudanças notificadas aos user agents e tecnologias assistivas. |

Detalhe do 2.5.8:
- Spacing: alvos menores que 24 por 24 ficam posicionados de modo que um círculo de 24 CSS pixels de diâmetro não cruze outro alvo (a fonte detalha o círculo de cada alvo pequeno).
- Equivalent: função disponível por outro controle na mesma página que atende ao critério.
- Inline: alvo dentro de uma frase, ou limitado pela line-height do texto que não é alvo.
- User Agent Control: tamanho definido pelo user agent e não modificado pelo autor.
- Essential: apresentação particular é essencial ou exigida por lei.

Não verificado: texto normativo completo de 2.4.11, 2.4.7, 2.5.3 e 2.1.2 (só as frases-chave); se `prefers-reduced-motion` aparece na WCAG 2.2 (não apareceu nos primeiros 200000 de 269706 caracteres lidos; o resto, glossário e anexos, não foi lido); tamanho mínimo visível do indicador de foco.
