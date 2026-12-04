---
name: revisao-regras-backend
disable-model-invocation: true
description: Revisa um diff do backend em 3 pontos que o lint não pega - fronteira entre módulos e limite de plano, escopo por dono do recurso e throttle, e teste que não confere o resultado. Use ao revisar PR ou diff que toca packages/backend.
---

# Revisão de regras do backend

Escopo: `git diff <base>...HEAD` (base padrão `main`) ou `gh pr diff <número>`. Leia o diff inteiro e o código que ele conecta. Não reescreva código e não comente estilo que o lint já pega. Regras de origem: `CLAUDE.md` e `packages/backend/CLAUDE.md`.

## O que olhar
1. **Módulo e plano.** Regra de negócio fica no service do módulo dono; sem importar service/entidade interna de outro módulo para reimplementar a regra dele. Limite de plano passa por `PlanAccessService`, nunca por query ad hoc em `Subscription`/`Plan`.
2. **Dono do recurso e throttle.** Recurso do usuário é lido e alterado com `where: { userId }`; ID ou role vindos do cliente não são confiados. Rota nova com `@Public()` ou sem throttle precisa pular os dois throttlers (`default` e `api-key`), nunca só um.
3. **Teste confere o cenário.** O `it` assevera o resultado (retorno, estado, chamada na fronteira externa), não só executa o código. Erro novo tem teste do caminho de erro. Sem `skip`, `only`, assert removido ou `eslint-disable` novos (convenção desta revisão, mesma do `reviewer`).

## Classificação
- `BLOQUEIA`: recurso sem escopo de usuário, limite de plano fora do `PlanAccessService`, import de interno de outro módulo, `@SkipThrottle` parcial, teste existente enfraquecido ou apagado.
- `SUGESTÃO`: teste novo sem assert do resultado, nome de teste vago, regra duplicada que já existe no service dono, mock além da fronteira externa.
- `DÚVIDA`: intenção que o diff não deixa clara; pergunte em vez de afirmar.

## Saída
Uma linha por achado, do mais grave ao menos grave:

`BLOQUEIA|SUGESTÃO|DÚVIDA arquivo:linha - problema - por que importa`

Exemplo:
`BLOQUEIA packages/backend/src/modules/x/x.service.ts:42 - findUnique por id sem userId - outro usuário lê o recurso trocando o id na URL`

Termine com o que não foi verificado. Sem achados: diga isso e o que foi conferido.
