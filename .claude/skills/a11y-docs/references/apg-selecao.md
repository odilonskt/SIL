# APG: Tabs, Combobox e Listbox

Fontes: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/ , .../combobox/ , .../listbox/

## Tabs
- Papéis: `tablist` (rótulo por `aria-labelledby` se houver rótulo visível, senão `aria-label`), `tab`, `tabpanel`.
- Cada `tab` tem `aria-controls` para seu `tabpanel`; a aba ativa tem `aria-selected="true"`, as outras `false`; cada `tabpanel` tem `aria-labelledby` para sua `tab`.
- Lista vertical: `aria-orientation="vertical"` (padrão: horizontal).
- Teclado: Tab entra na aba ativa; depois Tab vai ao tabpanel. Setas esquerda/direita movem o foco entre abas com ciclo (opcionalmente ativam). Space ou Enter ativam se não ativou no foco. Home/End (opcionais): primeira/última aba. Em lista vertical, baixo/cima fazem o papel de direita/esquerda; lista horizontal não responde a baixo/cima.
- Ativação automática é recomendada quando os painéis aparecem sem latência perceptível.
- Se o tabpanel não tem focável, ou o primeiro conteúdo não é focável, `tabindex="0"` no tabpanel.

## Combobox
- Campo com `role="combobox"` e popup `listbox`, `tree`, `grid` ou `dialog`. Somente-seleção não aceita digitar; editável aceita.
- ARIA: `aria-controls` para o popup; `aria-expanded` `false`/`true`; `aria-haspopup` só se o popup não for listbox (`grid`, `tree`, `dialog`); `aria-autocomplete` `none`, `list` ou `both`; `aria-selected="true"` no `option` visualmente selecionado.
- Foco DOM fica no combobox; `aria-activedescendant` aponta o item focado no popup (listbox/grid/tree).
- Teclado no campo: Tab (só o combobox entra na sequência); seta para baixo move ao popup; seta para cima (opcional) ao último; Escape fecha o popup; Alt+seta para baixo (opcional) abre sem mover o foco.
- No popup listbox: Enter aceita a opção, fecha e põe o valor no campo; Escape fecha e volta o foco ao campo; setas movem entre opções; caracteres imprimíveis (editável) voltam ao campo.

## Listbox
- `listbox` no container, `option` em cada item (ou dentro de `group` com nome acessível); nome por `aria-labelledby`/`aria-label` quando fora de outro widget.
- `aria-multiselectable="true"` para múltipla; `aria-selected` ou `aria-checked` (um só; convenção recomendada: `aria-selected` em seleção única, `aria-checked` em múltipla).
- `aria-setsize` e `aria-posinset` se as opções carregam dinamicamente.
- Teclado: setas movem o foco; Home/End (opcionais; muito recomendados com mais de 5 opções); type-ahead recomendado. Múltipla: Space alterna a seleção.
- Opções não aceitam elementos interativos dentro; o nome da opção é texto plano.

Não verificado: listas e abas com `dir="rtl"` (as páginas lidas não tratam); seleção que segue o foco e exemplos de código não foram transcritos.
