# APG: Dialog (modal), Disclosure, Menu button e Menu

Fontes: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ , .../disclosure/ , .../menu-button/ , .../menu/

## Dialog (Modal)
- Conteúdo atrás é inerte; Tab e Shift+Tab mantêm o foco dentro do dialog.
- Ao abrir: foco vai para um elemento dentro. Em geral o primeiro focável; conteúdo longo ou estruturado (listas, tabelas): `tabindex="-1"` num elemento estático no início, e omitir `aria-describedby`. Passo final difícil de reverter: considere focar a ação menos destrutiva.
- Tab: próximo tabbable; do último volta ao primeiro. Shift+Tab: o inverso. Escape: fecha.
- Ao fechar: foco volta ao elemento que abriu, salvo se ele não existir mais ou o fluxo pedir outro alvo.
- Deve haver botão visível de fechar/cancelar na sequência de Tab.
- ARIA: `role="dialog"` no container, com tudo que opera o dialog dentro dele; `aria-modal="true"`; nome por `aria-labelledby` (título visível) ou `aria-label`; `aria-describedby` opcional, só para conteúdo simples.
- `aria-modal="true"` só quando o código impede toda interação externa e o estilo visual obscurece o exterior.

## Disclosure
- Botão (`button`) que mostra/oculta uma seção. Enter e Space alternam.
- `aria-expanded` no botão: `true` visível, `false` oculto. `aria-controls` (opcional) aponta para o conteúdo.

## Menu button
- Botão com `aria-haspopup` = `menu` ou `true`; `aria-expanded` `true`/`false`; `aria-controls` opcional para o `menu`.
- Enter e Space: abrem o menu e focam o primeiro item. Seta para baixo (opcional): abre e foca o primeiro. Seta para cima (opcional): abre e foca o último.

## Menu (depois de aberto)
- Itens: `menuitem`, `menuitemcheckbox`, `menuitemradio`; `aria-checked="true"` se marcado; `aria-disabled="true"` se desabilitado (focável, não ativável).
- Seta para baixo/cima: próximo/anterior item (com ou sem ciclo). Home/End: primeiro/último se não houver ciclo.
- Enter: ativa o item e fecha o menu (em item com submenu, abre-o). Space é opcional; em checkbox/radio não fecha o menu.
- Caractere imprimível (opcional): foca o próximo item cujo rótulo começa com ele.
- Escape: fecha o menu e devolve o foco a quem o abriu. Tab/Shift+Tab: tira o foco e fecha os menus.
- Foco: container com `aria-activedescendant`, ou cada item com `tabindex="-1"`. O autor move o foco ao item ao abrir.
- Nome do menu: `aria-labelledby` apontando para o botão, ou `aria-label`.

Não verificado: página Alert Dialog (`alertdialog`) não lida; nenhuma página APG "Status" lida; teclas de seta em menu com `dir="rtl"` não constam nas páginas lidas.
