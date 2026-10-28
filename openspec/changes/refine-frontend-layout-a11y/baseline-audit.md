# Linha de base da auditoria (antes de qualquer mudança de UI)

> **Ressalva:** esta linha de base foi medida em `http://127.0.0.1:3000`, origem em que o `next dev` do Next 16 **não
> hidrata** (descoberto depois, ver `docs/FRONTEND_UI.md`). Ela cobre só o HTML renderizado no servidor. Valem como estão
> as conclusões que dependem de layout e estilo estáticos (rolagem horizontal da Landing, anel de foco de 2,58:1, alvos
> pequenos); não valem para o que depende de JavaScript (alternador de tema, menu móvel, estados de formulário). O
> resultado final (`final-audit.md`) foi medido em `localhost:3000`, com hidratação. A medição de alvos também foi
> refinada depois (exclui o `<input>` escondido do Radix, o skip link de 1 px e links dentro de frase), então os
> números de "< 24 px" abaixo incluem esse ruído e não são comparáveis um a um com o resultado final.

Gerada em 2026-10-26 com `packages/frontend/scripts/a11y-audit.js` (axe-core 4.14.0 + medições próprias) no
Chromium do `playwright-cli`, contra `http://127.0.0.1:3000`, sem usuário logado, idioma `pt`.
Colunas: rolagem horizontal da página (largura do conteúdo entre parênteses), controles com menor lado < 24 px e
< 44 px, menor controle, contraste do anel de foco do primeiro controle que recebe Tab (meta ≥ 3:1) e violações
sérias ou críticas do axe.

| Página | Largura | Tema | Rolagem horizontal | < 24 px | < 44 px | Menor | Foco | axe (sério/crítico) |
|---|---|---|---|---|---|---|---|---|
| `/` | 320 | claro | **sim (376)** | 8 | 16 | 273×20 | 2,58 | aria-prohibited-attr (6) |
| `/` | 390 | claro | não | 8 | 16 | 343×20 | 2,58 | aria-prohibited-attr (6) |
| `/` | 768 | claro | **sim (816)** | 10 | 20 | 94×20 | 2,58 | aria-prohibited-attr (6), label-content-name-mismatch (1) |
| `/` | 1440 | claro | não | 12 | 21 | 95×20 | 2,58 | aria-prohibited-attr (6), label-content-name-mismatch (1) |
| `/login` | 320 a 1440 | claro | não | 4 a 5 | 4 a 5 | 13×13 | 2,58 | target-size (1) |
| `/register` | 320 a 1440 | claro | não | 5 a 6 | 6 a 7 | 13×13 | 2,58 | aria-progressbar-name (1), target-size (2) |
| `/` | 320 a 1440 | escuro | igual ao claro | igual | igual | igual | 4,18 | igual ao claro |
| `/login` | 320 a 1440 | escuro | não | 4 a 5 | 4 a 5 | 13×13 | 3,78 | target-size (1) |
| `/register` | 320 a 1440 | escuro | não | 5 a 6 | 6 a 7 | 13×13 | 3,78 | aria-progressbar-name (1), target-size (2) |

## Leitura

- **Anel de foco do tema claro: 2,58:1.** Abaixo de 3:1, como o design calculou (≈ 2,6:1). O tema escuro passa
  (3,78 a 4,18). O anel atual é de 1 px no `Input`.
- **Landing com rolagem horizontal a 320 px (376) e a 768 px (816).** Não estava prevista no design. Causa (medida
  procurando elementos que passam da janela sem ancestral que corte o overflow): o bloco da direita do cabeçalho
  (idioma, tema, Entrar, Criar conta) mede 256 px a 320 px e 331 px a 768 px, onde a navegação inline já aparece
  (`md`). Os marquees passam da janela mas são cortados pelos pais. A 390 e 1440 px não ocorre. Consequência no
  design: o menu passa a valer abaixo de `lg`.
- **Alvos pequenos:** o menor controle é um checkbox de 13×13 px em `/login` e `/register`; a Landing tem links de
  20 px de altura.
- **Sem violação de `color-contrast` do axe** em nenhuma das páginas, nos dois temas. O par `--muted-foreground` sobre
  `--muted` (≈ 4,3:1 pelo cálculo do design) não aparece nestas telas; a tarefa 2.1 decide se o ajuste do token
  continua necessário.
- Violações de estrutura vistas pelo axe e ainda não cobertas pelas tarefas: `aria-prohibited-attr` (6 nós) e
  `label-content-name-mismatch` na Landing, `aria-progressbar-name` (indicador de força da senha) no Cadastro.
- O console de `/login` mostra 401 de `/auth/me` e 404 de `favicon.ico`, esperados sem sessão e fora desta change.

## Pendente

- `/dashboard` e o passo de 2FA exigem usuário logado; entram na linha de base assim que houver sessão no navegador.
- Idioma `ar` (RTL) e zoom de 200% ainda não medidos; ficam para a verificação das tarefas 4.2, 5.3 e 7.1.
