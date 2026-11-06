# Issues: labels, milestones e triagem

Como as issues do GitHub são organizadas. Ao abrir ou triar uma issue, aplique **uma versão**, **pelo menos uma
área** e, se couber, **um tipo**.

## Versão (label + milestone)

A versão diz em que entrega a issue entra. O label e o milestone andam juntos.

| Label | Milestone | Significado |
|---|---|---|
| `v1` + `mvp` | `v1 (MVP)` | Necessário para lançar |
| `v1.1` | `v1.1` | Logo depois do lançamento |
| `v2` | `v2` | Próxima leva de funcionalidades |
| `v3` | `v3` | Futuro / exploratório |

`mvp` hoje marca exatamente as mesmas issues que `v1`.

## Área

| Label | Escopo |
|---|---|
| `area:backend` | `packages/backend` (NestJS, Prisma, API) |
| `area:frontend` | `packages/frontend` (Next.js, telas, i18n) |
| `area:devops` | CI, Docker, deploy, infraestrutura |

Uma issue ponta a ponta leva as duas áreas. Nas issues antigas, a área veio do prefixo do título (`[backend]`,
`[frontend]`, `[devops]`). Nas issues `[qa]`, `[security]` e `[ai-task]`, ela foi deduzida dos caminhos e termos citados
no corpo. Se a área estiver errada, corrija à mão.

## Tipo

| Label | Quando usar |
|---|---|
| `bug` | Comportamento errado |
| `enhancement` | Funcionalidade nova ou melhoria |
| `security` (+ `fix`) | Falha de segurança; `fix` marca as que já têm correção especificada |
| `documentation` | Só documentação |
| `tipo:qa` | Defeito achado no teste de aceite (agente `qa`) |
| `tipo:spec-ia` | Issue escrita no formato do template `ai-task` |
| `tipo:tracking` | Issue guarda-chuva / acompanhamento |
| `tipo:decisao` | Decisão de produto pendente do dono |

## `ai-task` não é label de organização

O label `ai-task` **dispara** o workflow `.github/workflows/ai-task.yml`, que abre um PR gerado por IA. Ele só é
aplicado por quem tem permissão de triagem, de propósito, issue a issue. Para filtrar as specs nesse formato sem disparar
nada, use `tipo:spec-ia`.

## Filtros úteis

```bash
gh issue list --milestone "v1 (MVP)" --label area:backend
gh issue list --label security --label v1
gh issue list --label tipo:qa --state open
```

## Prefixo do título

Continue usando o prefixo `[backend]`, `[frontend]`, `[devops]`, `[qa]`, `[security]`, `[ai-task]`, `[tracking]` ou
`[decisão]`, seguido de `área: descrição`. O prefixo ajuda a ler a lista. Os filtros devem usar os labels.
