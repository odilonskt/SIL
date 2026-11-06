## ADDED Requirements

### Requirement: Aprovar e rejeitar um post usam claim atômico
`SalesPostsService.approve` e `SalesPostsService.reject` SHALL comparar-e-trocar o status num único `updateMany` que
inclui `status: 'DRAFT'` na condição (`where`), nunca escrever com `where` baseado só em `id`/`userId`. Quando o
`count` da escrita não for exatamente 1, o método SHALL lançar um erro distinto de "não encontrado" (ex.:
`ConflictException`, 409) sem enfileirar nenhum disparo.

#### Scenario: Duas aprovações concorrentes do mesmo post
- **WHEN** duas chamadas de `approve(userId, id)` para o mesmo post `DRAFT` rodam concorrentemente (ambas leem
  `DRAFT` em `getOwnedDraft` antes de qualquer escrita)
- **THEN** exatamente uma delas grava `status: 'SCHEDULED'` e chama `dispatchQueue.enqueue`; a outra recebe um erro
  (não 200) e não enfileira nada

#### Scenario: Aprovação depois de rejeição concorrente
- **WHEN** `reject(userId, id)` grava `CANCELED` antes de `approve(userId, id)` tentar seu `updateMany`
- **THEN** o `updateMany` de `approve` afeta 0 linhas (o `where` exige `status: 'DRAFT'`), `approve` lança o erro de
  conflito e não enfileira

#### Scenario: Rejeição depois de aprovação concorrente
- **WHEN** `approve(userId, id)` grava `SCHEDULED` antes de `reject(userId, id)` tentar seu `updateMany`
- **THEN** o `updateMany` de `reject` afeta 0 linhas, `reject` lança o erro de conflito, e o post segue `SCHEDULED`
  (o disparo enfileirado por `approve` não é cancelado por uma rejeição tardia)
