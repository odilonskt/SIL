# Mocks do canvas

**Dados de exemplo, não são dados reais.** Servem só para testes e para desenhar as telas antes da API existir.

## Origem

`documents/feed.json`, `documents/stories.json` e `documents/status.json` são cópias exatas de
`packages/backend/src/modules/canvas/fixtures/` (contrato do documento, issue #862, PR #933, commit `5fdf0678`).
O contrato completo está em `docs/CANVAS_CONTRATO.md`.

`api/designs-*/` são cópias exatas de `packages/backend/src/modules/canvas/fixtures/api/designs-*/` (API de artes,
issue #864, PR #935, commit `65e9d3f9`). Cada arquivo é `<status>-<cenário>.json` no formato
`{ "request": { method, path, body? }, "status": N, "body": ... }`. Só o `status` e o `code` são contrato; o texto de
`message` pode mudar e nunca é mostrado ao usuário. O corpo do `429-throttled` não foi verificado pelo back.

Os arquivos são copiados, não importados: o ESLint (Nx `depConstraints`) proíbe o front importar código do back.

## Regras

- Não edite estes arquivos à mão. Se o contrato mudar no back, copie de novo e atualize o commit acima.
- Os `uploadId` são ids de exemplo: não existe imagem por trás deles.
- Não use estes arquivos em código de produção, só em testes e mocks.
