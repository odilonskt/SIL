---
name: code-review-bdd
description: Revisa um diff verificando se cada cenário BDD (Dado/Quando/Então do OpenSpec) tem teste e comportamento real, com checklist de módulo, erro e teste. Use ao pedir code review, revisão de PR/diff ou antes de abrir pull request.
---

# Code review BDD

Escopo: `git diff <base>...HEAD` (base padrão `main`) + `openspec/changes/<nome>/specs/`. Leia o diff inteiro antes de comentar. Não reescreva código, não comente estilo que o lint já pega.

## Passos
1. **Cenários.** Para cada cenário (WHEN/THEN) da spec: ache o teste que o cobre (`grep` pelo texto do cenário ou do `describe/it`) e confira que o THEN é assertado, não só o WHEN executado. Sem teste = achado.
2. **Teste de verdade.** Nome do `it` descreve comportamento (`dado X, quando Y, então Z`); mock só na fronteira externa; sem `skip`, `only`, assert removido, `@ts-ignore`, `eslint-disable` novos.
3. **Caminho de erro.** Todo erro novo tem teste do caminho de erro; só caminho feliz = cobertura incompleta.
4. **Erro.** Erro esperado vira retorno/exceção tipada do Nest; `catch` vazio ou log genérico bloqueia.
5. **Módulo.** Regra de negócio no service do módulo dono; sem import cruzado de internos de outro módulo; `where: { userId }` em recurso do usuário.

## Severidade
- `BLOQUEIA`: cenário sem teste, `catch` vazio, injeção, recurso sem escopo de usuário, teste enfraquecido.
- `AJUSTE`: nome de teste vago, mock excessivo, erro sem tipo.
- `NOTA`: informativo.

## Saída (uma linha por achado, mais grave primeiro)
`BLOQUEIA|AJUSTE|NOTA path:linha - problema -> correção`

Exemplo:
`BLOQUEIA src/modules/x/x.repo.ts:42 - query por concatenação de string -> usar Prisma/parametrizada, como em orders.repo.ts`

Termine com `cenários: <cobertos>/<total>` e o que não foi verificado.
