# Mocks do canvas

**Dados de exemplo, não são dados reais.** Servem só para testes e para desenhar as telas antes da API existir.

## Origem

`documents/feed.json`, `documents/stories.json` e `documents/status.json` são cópias exatas de
`packages/backend/src/modules/canvas/fixtures/` (contrato do documento, issue #862, PR #933, commit `5fdf0678`).
O contrato completo está em `docs/CANVAS_CONTRATO.md`.

Os arquivos são copiados, não importados: o ESLint (Nx `depConstraints`) proíbe o front importar código do back.

## Regras

- Não edite estes arquivos à mão. Se o contrato mudar no back, copie de novo e atualize o commit acima.
- Os `uploadId` são ids de exemplo: não existe imagem por trás deles.
- Não use estes arquivos em código de produção, só em testes e mocks.
