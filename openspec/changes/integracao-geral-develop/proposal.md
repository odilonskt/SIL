## Why

Há 159 issues abertas e 34 PRs abertos (contagem de 2026-12-14 por `gh`). Os PRs formam pilhas e dois PRs de integração (#996, #997) duplicam o que as pilhas já fazem. Sem um mapa único, issues ficam sem dono, a ordem de merge na `develop` gera conflito e decisões do dono (Node 24, destino do #978) ficam implícitas.

## What Changes

Esta change é **só de organização**: não altera código nem regra de negócio. Entrega:

1. Matriz issue -> PR por épico (`tasks.md`, grupo 1).
2. Ordem de integração na `develop` com estado (conflito/CI) de cada PR (`design.md`).
3. Lacunas: 119 issues sem PR, em lotes priorizados com tarefa verificável (`tasks.md`, grupos 3-9).
4. Critérios de aceite em GIVEN/WHEN/THEN por capability (`specs/`).
5. Decisões do dono, listadas e não decididas (`design.md`).

Fora de escopo: decidir as questões do dono, comentar/fechar PRs ou issues, mudar valores comerciais (só se cita o BR-ID), implementar qualquer lote.

## Capabilities

### New Capabilities
- `integracao-develop`: ordem e critérios para integrar PRs abertos na `develop`.
- `cobertura-issues`: toda issue aberta tem PR, lote ou decisão registrada.

### Modified Capabilities
Nenhuma.

## Impact

Só `openspec/changes/integracao-geral-develop/`. Sem migration, sem env. Contagens (159 issues, 34 PRs, 40 issues com PR, 119 sem) vêm de `gh` em 2026-12-14; "com PR" é por título/matriz, não pelo corpo dos PRs (não verificado) e envelhecem: reconferir antes de executar.
