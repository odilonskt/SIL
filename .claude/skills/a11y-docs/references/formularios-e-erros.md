# Formulários, erros, nome acessível e status

Fontes: https://www.w3.org/TR/WCAG22/ (3.3.1, 3.3.2, 3.3.3, 4.1.2, 4.1.3, 2.5.3, 1.3.1, 1.1.1),
https://www.w3.org/WAI/WCAG22/quickref/ , https://www.w3.org/WAI/ARIA/apg/patterns/combobox/ , .../alert/

## Critérios (níveis também em criterios-wcag.md)
- 3.3.2 Labels or Instructions (A): "Labels or instructions are provided when content requires user input."
- 3.3.1 Error Identification (A): se um erro de entrada é detectado automaticamente, o item em erro é identificado e o erro é descrito ao usuário em texto.
- 3.3.3 Error Suggestion (AA): se o erro é detectado automaticamente e as sugestões de correção são conhecidas, elas são dadas ao usuário, a menos que comprometa a segurança ou a finalidade do conteúdo.
- 4.1.2 Name, Role, Value (A): todo componente de UI (inclui elementos de formulário, links e componentes gerados por script) tem nome e papel determináveis programaticamente.
- 2.5.3 Label in Name (A): o nome acessível contém o texto apresentado visualmente (botão com texto visível não pode ter nome acessível que o ignore).
- 1.1.1 Non-text Content (A): ícone ou imagem que transmite informação precisa de alternativa em texto com o mesmo propósito; decorativo é exceção listada.
- 1.3.1 Info and Relationships (A): relação rótulo-campo e estrutura visual também precisam estar em marcação ou texto.
- 4.1.3 Status Messages (AA): mensagens de status determináveis por papel ou propriedades, apresentáveis por tecnologia assistiva sem receber foco.

## Do APG (nome acessível, padrão Combobox)
- Se o rótulo visível puder usar o elemento HTML `label` (ex.: `input`), use `label`.
- Senão, com rótulo visível, `aria-labelledby` apontando para ele; senão, `aria-label`.
- Combobox e listbox podem ser marcados obrigatórios com `aria-required="true"`; menu button não.
- Listbox fora de outro widget exige `aria-labelledby` (rótulo visível) ou `aria-label`.
- Dialog: `aria-labelledby` para o título visível, ou `aria-label`.

## Do APG (Alert)
- Papel `alert`: mensagem breve e importante que chama a atenção sem interromper a tarefa.
- Alert inserido dinamicamente é anunciado pela maioria dos leitores de tela; alerts já presentes ao carregar a página não são anunciados.
- Alert não deve mudar o foco do teclado nem sumir sozinho; alertas frequentes prejudicam a usabilidade.
- Para interromper o fluxo, a página remete ao padrão Alert Dialog.

Não verificado (as fontes lidas não dizem): como ligar a mensagem de erro ao campo (`aria-describedby`, `aria-invalid`); `role="status"` e `aria-live` (a página Alert não os cita); `autocomplete` (critério 1.3.5 não lido); comportamento de `dir`/`lang` em RTL; texto completo de 4.1.3 além da frase-chave.
