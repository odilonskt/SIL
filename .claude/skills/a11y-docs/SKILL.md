---
name: a11y-docs
description: Índice de referências oficiais de acessibilidade (WCAG 2.2 e ARIA Authoring Practices Guide) para construir e revisar telas. Use ao criar ou revisar botão ou ícone sem texto, formulário, mensagem de erro, modal, seletor/combobox, abas, menu, foco, contraste, tamanho de alvo, idioma ou ao fazer revisão de acessibilidade.
---

# a11y-docs

Fontes: WCAG 2.2 (https://www.w3.org/TR/WCAG22/), Quick Reference (https://www.w3.org/WAI/WCAG22/quickref/) e APG (https://www.w3.org/WAI/ARIA/apg/). Leia só o arquivo da tarefa. Cada arquivo termina com "Não verificado": o que está lá não é fato.

## Tarefa -> referência

| Tarefa | Leia |
|---|---|
| Botão/ícone sem texto, nome acessível, texto alternativo | references/formularios-e-erros.md |
| Campo, rótulo, erro, mensagem de status | references/formularios-e-erros.md |
| Contraste, foco, teclado, alvo, zoom, idioma, animação | references/criterios-wcag.md |
| Modal, disclosure, menu button, menu | references/apg-sobreposicoes.md |
| Abas, combobox, listbox (seletor) | references/apg-selecao.md |

## Checklist de revisão de tela

- [ ] Todo ícone ou imagem informativa tem alternativa em texto; decorativo é exceção (1.1.1, A)
- [ ] Todo componente tem nome e papel determináveis; o nome contém o texto visível (4.1.2, A; 2.5.3, A)
- [ ] Todo campo tem rótulo ou instrução (3.3.2, A) e relações em marcação (1.3.1, A)
- [ ] Erro identifica o campo e descreve em texto (3.3.1, A); dá sugestão quando conhecida (3.3.3, AA)
- [ ] Texto 4.5:1 (grande 3:1) nos dois temas (1.4.3, AA); componentes e estados 3:1 (1.4.11, AA)
- [ ] Tudo funciona só com teclado (2.1.1, A) e sem armadilha de foco (2.1.2, A)
- [ ] Ordem de foco preserva sentido (2.4.3, A); foco visível (2.4.7, AA); não oculto por conteúdo do autor (2.4.11, AA)
- [ ] Alvos de ponteiro de pelo menos 24 por 24 CSS pixels, ou exceção (2.5.8, AA)
- [ ] Mensagem de status chega à tecnologia assistiva sem tirar o foco (4.1.3, AA)
- [ ] Idioma da página e dos trechos em outro idioma determináveis (3.1.1, A; 3.1.2, AA)
- [ ] Texto até 200 por cento (1.4.4, AA); sem rolagem em duas dimensões a 320 CSS pixels (1.4.10, AA)
- [ ] Animação por interação pode ser desligada (2.3.3, AAA: acima do alvo A/AA)
- [ ] Modal, abas, combobox e menu seguem teclas e papéis do APG (arquivos APG acima)

## No SIL (conferido em `packages/frontend`, 2026-11-30)
- Modal, select, tabs, dropdown, tooltip e accordion vêm de primitivos do Radix e o `cmdk` cuida da busca: papéis e teclas já vêm prontos. Revise o **nome acessível**, o rótulo e o foco que a tela passa a eles, não reescreva o primitivo.
- `axe-core` roda em testes por `src/test-utils/axe.tsx`. Não há `eslint-plugin-jsx-a11y` no `eslint.config.mjs`.
- `<html lang dir>` vem de `getLocaleDirection` (`ar` = RTL) no layout raiz; tema claro/escuro por classe `.dark`.

## Regras

- Cite critério e nível exatamente como nos arquivos; não afirme o que está em "Não verificado".
- Os temas claro/escuro e RTL (árabe) não têm regra própria nas fontes lidas: aplique os mesmos critérios em cada tema e idioma, e teste.
