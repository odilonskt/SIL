# Como o time trabalha nas issues

Resumo prático. O ciclo completo (spec → PR → deploy) está em `WORKFLOW.md`; a regra do MVP em `MVP_BACKLOG.md`.

## Regra de ouro

1. **MVP primeiro.** Pegue issue com label `mvp` antes de qualquer outra. Pós-MVP (`v1.1`, `v2`, `v3`) só depois.
2. **Uma pessoa por issue.** Quem pega se atribui (`Assignees`) e avisa no grupo.
3. **PR sempre com `Refs #N`**, nunca `Closes`/`Fixes`/`Resolves`; Mateus (`MateusFelipe64`) como revisor.
4. **Sem segredo** em issue, PR, log ou commit.

## Quem trabalha em quê (duplas)

| Frente | Épico | Back | Front |
|---|---|---|---|
| Canvas (modelo de produto com IA) | #680 | Pedro | Beatriz |
| Chatbot (pesquisa de produto e funil) | #686 | Sérgio | Stella |

Cada épico tem issues pai (feature) e, dentro delas, uma issue **back** e uma **front** (label `tipo:sub`). O back publica o contrato da API primeiro; o front consome só a API.

## Labels

| Label | Para que serve |
|---|---|
| `v1` + `mvp` | Entra no lançamento |
| `v1.1`, `v2`, `v3` | Depois do lançamento |
| `tipo:epic` | Épico; agrupa as filhas |
| `tipo:sub` | Filha de um épico (back ou front) |
| `tipo:qa` | Roteiro de teste de uma entrega (não é trabalho de código) |
| `tipo:tracking` | Painel de acompanhamento |
| `area:*`, `equipe:*` | Onde mexe e quem faz |
| `prioridade:P0..P3` | P0 trava o lançamento |

## Filtros prontos (GitHub → Issues → barra de busca)

- Trabalho do MVP, sem QA: `is:open label:mvp -label:tipo:qa -label:tipo:epic`
- QA do MVP: `is:open label:mvp label:tipo:qa`
- Só o que trava o lançamento: `is:open label:mvp label:prioridade:P0`
- Minha fila (back): `is:open label:equipe:back label:tipo:sub assignee:@me`
- Minha fila (front): `is:open label:equipe:front label:tipo:sub assignee:@me`
- Pós-MVP: `is:open -label:mvp`

## Fluxo de uma issue

1. Leia a issue inteira: **Critérios de aceite**, **Como validar**, **Segurança** e, se houver, **Tratamento de IA** (templates em `.github/ISSUE_TEMPLATE/`).
2. Branch `feat/…`, `fix/…`, `chore/…` a partir de `develop`.
3. Implemente e rode os testes do que mexeu (`teste-leve`: um passo pesado de cada vez).
4. PR para `develop` com o modelo preenchido, **Verificado / Não verificado** honestos e `Refs #N`.
5. QA testa pelo roteiro da issue `[qa]`; Mateus revisa; só então merge.
6. A issue fecha à mão só quando a mudança chegar na `main` (o PR para `develop` usa `Refs`, que não fecha).

## Antes do deploy (lembrete)

Segurança P0 (#689) → deploy AWS (#894) → e-mail (#691) → planos (#688). Etapas e donos em #894.
