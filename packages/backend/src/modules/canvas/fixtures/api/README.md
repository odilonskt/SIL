# Respostas de exemplo da API do canvas

Dados de exemplo, não é resposta real: não existe rota nem controller do canvas ainda (a #864 cria). Servem para o
front desenhar telas e testes antes do back. Contrato e tabela de rotas: `docs/CANVAS_CONTRATO.md`.

## Como usar no front

Copie a pasta `fixtures/api/` para dentro do pacote do front (por exemplo `packages/frontend/src/mocks/canvas/`).
Não importe entre pacotes, e nenhum código de produção do back importa daqui (o teste `canvas-fixtures.spec.ts`
confere).

## Convenção

`<operação>/<status>-<cenário>.json`, com `{ "request": { method, path, body? }, "status": N, "body": ... }`.
O número do nome é o `status` do arquivo. Pastas: designs-list, designs-create, designs-get, designs-update,
designs-delete, designs-duplicate, uploads-create, uploads-file (só erros; o sucesso é binário), ai-suggest,
exports-create, exports-get, templates-save, templates-list, templates-use.

- `204-deleted` tem `body: null` (delete não devolve corpo).
- No upload, `request.body` descreve os campos do multipart, não um JSON.
- Ids são `00000000-0000-4000-8000-0000000000NN`, datas fixas e URLs só em `https://api.example.com/...` com
  assinatura `exemplo`.

## O que é contrato

Só o **status** e o **`code`** (`CANVAS_DOCUMENT_INVALID`, `CANVAS_DOCUMENT_TOO_LARGE`). O texto de `message` pode mudar.
Os erros de `CANVAS_*` não trazem `statusCode` (é assim que o filtro global devolve o corpo).
`400-too-large` (documento > 256 KB) e `413` (corpo acima do limite do parser) são casos diferentes.
`409-template-limit` é o teto de modelos por usuário (BR-CANV-014). `429-throttled`: o corpo NÃO foi verificado contra o pacote do throttler.
Lista paginada (`items, total, page, pageSize`) é provisória.
