# Contrato do documento do canvas

Contrato de entrada do documento do canvas (issue #862). Regras: BR-CANV-001 a BR-CANV-007 em
`docs/business-rules/CANVAS.md`. Código: `packages/backend/src/modules/canvas/`. Não há rota neste módulo: a API (#864)
e a validação da saída da IA (#870) reutilizam `parseCanvasDocument(raw: unknown): Promise<CanvasDocumentDto>`,
e o `ValidationPipe` global usa o mesmo `CanvasDocumentDto` (tamanho, formato x largura/altura e id único são
validadores de classe, então os dois caminhos não divergem).

## Documento

| Campo   | Tipo    | Regra                                                                   |
| ------- | ------- | ----------------------------------------------------------------------- |
| version | inteiro | somente `1`                                                             |
| format  | texto   | `feed`, `stories` ou `status`                                           |
| width   | inteiro | obrigatório; igual ao do formato (feed 1080, stories 1080, status 1080) |
| height  | inteiro | obrigatório; igual ao do formato (feed 1080, stories 1920, status 1920) |
| layers  | lista   | 0 a 30 camadas; `id` único no documento                                 |

Documento inteiro: no máximo 256 KB (JSON em UTF-8). Acima disso: 400 com `code: CANVAS_DOCUMENT_TOO_LARGE`.
Propriedade desconhecida em qualquer nível: 400.

## Camada (base, todas)

| Campo         | Tipo     | Faixa                                                                                                             |
| ------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| id            | texto    | `^[A-Za-z0-9_-]{1,36}$`, nunca um nome de `Object.prototype` (`constructor`, `toString`...) nem começado por `__` |
| type          | texto    | `image`, `logo`, `text`, `price_badge` (outro valor: 400)                                                         |
| x, y          | inteiro  | -3840 a 3840                                                                                                      |
| width, height | inteiro  | 1 a 3840                                                                                                          |
| rotation      | número   | -360 a 360                                                                                                        |
| opacity       | número   | 0 a 1                                                                                                             |
| zIndex        | inteiro  | 0 a 999                                                                                                           |
| aiGenerated   | booleano | obrigatório                                                                                                       |

### image e logo

| Campo    | Tipo | Regra                                                                             |
| -------- | ---- | --------------------------------------------------------------------------------- |
| uploadId | UUID | único campo de origem. `url`, `src`, `base64` são propriedades desconhecidas: 400 |

### text

| Campo      | Tipo    | Regra                                                               |
| ---------- | ------- | ------------------------------------------------------------------- |
| text       | texto   | 1 a 280 caracteres, texto puro (ver "Texto puro"); `\n` é permitido |
| fontFamily | texto   | Inter, Roboto, Montserrat, Open Sans                                |
| fontSize   | inteiro | 8 a 400                                                             |
| color      | texto   | `#RRGGBB`                                                           |
| align      | texto   | left, center, right                                                 |

### price_badge

| Campo                      | Tipo  | Regra                                                                                         |
| -------------------------- | ----- | --------------------------------------------------------------------------------------------- |
| text                       | texto | 1 a 40 caracteres, texto puro, uma linha (sem `\n`)                                           |
| backgroundColor, textColor | texto | `#RRGGBB`                                                                                     |
| fontFamily, fontSize       |       | como no `text` (decisão: o selo é texto desenhado, então segue as mesmas faixas; a confirmar) |

## Variáveis

O canvas usa `{{titulo}}`, `{{preco}}`, `{{loja}}`. É distinto de `{x}` dos templates de conteúdo (BR-CONT-004).
Uma `{{desconhecida}}` não é recusada: fica como texto literal (a #874 resolve só as conhecidas).

## Texto puro (text e price_badge)

O texto é puro: nunca é HTML nem Markdown, o front o desenha como texto. São recusados (400, regra `canvasPlainText`):
caracteres de controle (inclusive tab e CR), DEL e C1, soft hyphen, zero-width (U+200B, U+200C, U+200E, U+200F),
separadores de linha e parágrafo, controles bidi e invisíveis (U+2028 a U+202E, U+2060 a U+206F), BOM (U+FEFF),
surrogate solto (o `jsonb` do Postgres o recusa) e texto só com espaços. Decisões:

- `\n` é permitido no `text` (quebra de linha), não no `price_badge` (uma linha).
- U+200D (ZWJ) e U+FE0F ficam permitidos só dentro de emoji composto (ZWJ entre dois caracteres não ASCII);
  ZWJ solto é recusado.

## Entrada hostil

- `parseCanvasDocument` só aceita o que `JSON.parse` produz. Antes de serializar ou transformar, uma pré-checagem
  iterativa e com orçamento (profundidade 4, 2000 nós, 256 KB) recusa: referência circular, `bigint`, função,
  `undefined`, `Date`/`Map`/instância de classe, getter, número não finito (`NaN`, `Infinity`) e aninhamento fundo.
  O custo fica limitado pelo orçamento, não pelo tamanho da entrada.
- As chaves `__proto__`, `constructor` e `prototype` são recusadas em qualquer nível (o class-transformer as ignora em
  silêncio, o que deixaria passar uma "propriedade desconhecida"). O `id` da camada também não pode ser um nome de
  `Object.prototype`, para uma futura indexação por `id` (`byId[layer.id]`) não ser alvo de poluição.
- Números só como número JSON: `"100"` não vira `100`. O `ValidationPipe` de `main.ts` usa `transform: true` sem
  `enableImplicitConversion`; os testes cobrem o pipe com essas opções.

## Exemplos válidos

Feed:

```json
{
  "version": 1,
  "format": "feed",
  "width": 1080,
  "height": 1080,
  "layers": [
    {
      "id": "produto",
      "type": "image",
      "x": 0,
      "y": 0,
      "width": 1080,
      "height": 800,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 0,
      "aiGenerated": false,
      "uploadId": "3f2b8c1e-5a4d-4b7e-9c1a-0d2e4f6a8b10"
    },
    {
      "id": "logo",
      "type": "logo",
      "x": 40,
      "y": 40,
      "width": 160,
      "height": 160,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 1,
      "aiGenerated": false,
      "uploadId": "7a9c2d4e-1b3f-4c5d-8e6f-a1b2c3d4e5f6"
    },
    {
      "id": "titulo",
      "type": "text",
      "x": 40,
      "y": 820,
      "width": 900,
      "height": 120,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 2,
      "aiGenerated": false,
      "text": "{{titulo}}",
      "fontFamily": "Inter",
      "fontSize": 64,
      "color": "#111111",
      "align": "left"
    },
    {
      "id": "preco",
      "type": "price_badge",
      "x": 740,
      "y": 900,
      "width": 300,
      "height": 100,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 3,
      "aiGenerated": false,
      "text": "{{preco}}",
      "backgroundColor": "#E11D48",
      "textColor": "#FFFFFF",
      "fontFamily": "Montserrat",
      "fontSize": 48
    }
  ]
}
```

Stories:

```json
{
  "version": 1,
  "format": "stories",
  "width": 1080,
  "height": 1920,
  "layers": [
    {
      "id": "produto",
      "type": "image",
      "x": 0,
      "y": 300,
      "width": 1080,
      "height": 1000,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 0,
      "aiGenerated": false,
      "uploadId": "3f2b8c1e-5a4d-4b7e-9c1a-0d2e4f6a8b10"
    },
    {
      "id": "titulo",
      "type": "text",
      "x": 60,
      "y": 1350,
      "width": 900,
      "height": 120,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 1,
      "aiGenerated": false,
      "text": "{{titulo}} na {{loja}}",
      "fontFamily": "Inter",
      "fontSize": 64,
      "color": "#111111",
      "align": "left"
    },
    {
      "id": "preco",
      "type": "price_badge",
      "x": 700,
      "y": 1550,
      "width": 300,
      "height": 100,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 2,
      "aiGenerated": false,
      "text": "{{preco}}",
      "backgroundColor": "#E11D48",
      "textColor": "#FFFFFF",
      "fontFamily": "Montserrat",
      "fontSize": 48
    }
  ]
}
```

Status:

```json
{
  "version": 1,
  "format": "status",
  "width": 1080,
  "height": 1920,
  "layers": [
    {
      "id": "produto",
      "type": "image",
      "x": 0,
      "y": 200,
      "width": 1080,
      "height": 1100,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 0,
      "aiGenerated": false,
      "uploadId": "3f2b8c1e-5a4d-4b7e-9c1a-0d2e4f6a8b10"
    },
    {
      "id": "logo",
      "type": "logo",
      "x": 60,
      "y": 60,
      "width": 160,
      "height": 160,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 1,
      "aiGenerated": false,
      "uploadId": "7a9c2d4e-1b3f-4c5d-8e6f-a1b2c3d4e5f6"
    },
    {
      "id": "titulo",
      "type": "text",
      "x": 60,
      "y": 1350,
      "width": 900,
      "height": 120,
      "rotation": 0,
      "opacity": 1,
      "zIndex": 2,
      "aiGenerated": false,
      "text": "{{titulo}}",
      "fontFamily": "Inter",
      "fontSize": 64,
      "color": "#111111",
      "align": "left"
    }
  ]
}
```

## Exemplos inválidos (todos viram 400, `code: CANVAS_DOCUMENT_INVALID` salvo indicação)

| Regra                            | Exemplo                                                           | Erro esperado                                                                                         |
| -------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Formato fora da lista            | `"format": "banner"`                                              | 400, regra `isIn` em `format`                                                                         |
| Largura errada                   | `"format": "feed", "width": 1920`                                 | 400, `canvasDimensionMatchesFormat` em `width`                                                        |
| Mais de 30 camadas               | 31 itens em `layers`                                              | 400, `arrayMaxSize` em `layers`                                                                       |
| Mais de 256 KB                   | documento de 300 KB                                               | 400, `CANVAS_DOCUMENT_TOO_LARGE`                                                                      |
| Origem por URL                   | `{"type":"image","url":"https://x.com/a.png", ...}`               | 400, `whitelistValidation` em `layers.0.*` (o nome da propriedade desconhecida não volta na resposta) |
| Chave de protótipo               | `"__proto__"`, `"constructor"` ou `"prototype"` em qualquer nível | 400, `details: []`                                                                                    |
| Texto com controle ou zero-width | `"text": "a<U+200B>b"`                                            | 400, `canvasPlainText`                                                                                |
| Número não finito, ou como texto | `NaN`, `Infinity`, `"100"`                                        | 400, `isInt` ou `isNumber`                                                                            |
| Estrutura fora do orçamento      | 1 milhão de camadas, aninhamento fundo, referência circular       | 400, `details: []`                                                                                    |
| Origem por base64 ou src         | `"base64": "AAAA"` ou `"src": "..."`                              | 400, idem                                                                                             |
| uploadId inválido                | `"uploadId": "123"`                                               | 400, `isUuid`                                                                                         |
| Sem aiGenerated                  | camada sem o campo, ou `"aiGenerated": "false"`                   | 400, `isBoolean`                                                                                      |
| Tipo desconhecido                | `"type": "video"`                                                 | 400, `isIn` em `layers.N.type`                                                                        |
| Propriedade extra                | `"extra": 1` na raiz ou na camada                                 | 400, `whitelistValidation`                                                                            |
| Cor inválida                     | `"color": "red"`                                                  | 400, `matches`                                                                                        |
| Fonte fora da lista              | `"fontFamily": "Comic Sans"`                                      | 400, `isIn`                                                                                           |
| id duplicado                     | duas camadas com o mesmo `id`                                     | 400, `canvasUniqueLayerIds` em `layers`                                                               |

A resposta traz `details: [{ path, rules }]` com o caminho e o nome das regras, sem eco do valor enviado nem do nome
de propriedade desconhecida (vira `*`). Não há `target`, mensagem do class-validator nem nome de classe.

## Para a #864

O body parser JSON do Express tem limite padrão de 100 KB: a rota precisará de limite >= 256 KB (por exemplo
256 KB mais folga do envelope), senão documentos válidos serão cortados antes de chegar aqui.

O `ValidationPipe` global monta a resposta 400 com as mensagens do class-validator, que citam o nome da propriedade
desconhecida e valores (`isIn` lista os permitidos). Para a rota devolver o mesmo corpo seguro de
`parseCanvasDocument` (`code`, `details` sem eco), use um `exceptionFactory` próprio ou chame `parseCanvasDocument`
direto no handler. Antes do `parseCanvasDocument`, o `JSON.parse` do body-parser já terá rodado: o limite de 256 KB
da rota é o que limita esse custo.

O controller deve receber `@Body() body: unknown`, chamar `parseCanvasDocument(body)` e gravar o resultado do parse,
nunca o body cru. Usar `CanvasDocumentDto` direto no pipe global diverge: descarta `__proto__` em silêncio (o
`JSON.parse` o cria como chave própria e a função o recusa) e ecoa nomes de chaves nas mensagens.

`parseCanvasDocument` só recebe saída de `JSON.parse` (corpo HTTP e resposta do LLM), não objetos montados em código
com getters ou `Proxy`: a pré-checagem recusa getter, mas não é defesa contra `Proxy`. `layers` deve ser lista de
objetos simples; `null`, lista, número ou texto como camada dão 400 `CANVAS_DOCUMENT_INVALID`.

## Para a #872 (render)

Escape o texto das camadas se montar SVG ou HTML (`&`, `<`, `>`, aspas). Imponha orçamento de pixels e memória
(largura x altura, número de camadas) e timeout no render, para que um documento válido não esgote a infra.

## Para a #870 (saída da IA)

Rode `parseCanvasDocument` sobre o `JSON.parse` da resposta do modelo, nunca sobre texto cru, e trate o 400 como
"saída inválida" (sem repassar `details` ao usuário). `uploadId` válido ainda precisa de checagem de dono (#864/#870).

## Rotas da API (planejadas)

Ainda não existe rota nem controller (a #864 cria). As respostas de exemplo estão em
`packages/backend/src/modules/canvas/fixtures/api/<operação>/<status>-<cenário>.json` (ver o `README.md` da pasta) e o
teste `canvas-fixtures.spec.ts` confere que cada operação abaixo tem sua pasta. Os caminhos, corpos e a lista de erros
vêm das specs em `openspec/changes/add-canvas-backend/`. `provisório` = pode mudar na implementação; `decidido` = vem da
spec; `possível` = só acontece em corrida ou caso raro.

| Operação (pasta)           | Método e caminho                                                   | Corpo                                       | Resposta                                                                                                                               | Erros                                                                                                                                                                      | Estado                                                                                                          |
| -------------------------- | ------------------------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `designs-list` (#864)      | GET `/canvas/designs?format=&page=&pageSize=`                      |                                             | 200 `{ items, total, page, pageSize }`, itens em resumo `{ id, name, format, createdAt, updatedAt }` (sem `document`)                  | 400 formato inválido, 429                                                                                                                                                  | decidido (page >= 1, pageSize 1 a 50, padrão 20; ordem por updatedAt desc)                                      |
| `designs-create` (#864)    | POST `/canvas/designs`                                             | `{ name, document }`                        | 201 `{ id, name, format, document, createdAt, updatedAt }`                                                                             | 400 `CANVAS_DOCUMENT_INVALID` / `CANVAS_DOCUMENT_TOO_LARGE`, 403 `CANVAS_PLAN_LIMIT`, 404 `uploadId` de outro usuário (a partir da #866), 413, 429                         | decidido                                                                                                        |
| `designs-get` (#864)       | GET `/canvas/designs/:id`                                          |                                             | 200 arte                                                                                                                               | 400 id inválido, 404, 429                                                                                                                                                  | decidido                                                                                                        |
| `designs-update` (#864)    | PATCH `/canvas/designs/:id`                                        | `{ name?, document? }`                      | 200 arte                                                                                                                               | 400 (documento), 404, 413, 429                                                                                                                                             | decidido                                                                                                        |
| `designs-delete` (#864)    | DELETE `/canvas/designs/:id`                                       |                                             | 204 sem corpo (a fixture tem `body: null`)                                                                                             | 404, 429                                                                                                                                                                   | decidido                                                                                                        |
| `designs-duplicate` (#864) | POST `/canvas/designs/:id/duplicate`                               |                                             | 201 arte nova                                                                                                                          | 403 `CANVAS_PLAN_LIMIT`, 404, 429                                                                                                                                          | decidido                                                                                                        |
| `uploads-create` (#866)    | POST `/canvas/uploads` (multipart: `file`, `rightsConfirmed=true`) |                                             | 201 `{ id, mimeType, width, height, sizeBytes, url, expiresAt }`                                                                       | 400 tipo não permitido, acima de 4096x4096 ou direitos não confirmados, 403 `CANVAS_UPLOAD_LIMIT` (teto de 200 por usuário, a confirmar), 413 acima de 10 MB, 429 (10/min) | decidido                                                                                                        |
| `uploads-url` (#866)       | GET `/canvas/uploads/:id/url`                                      |                                             | 200 `{ url, expiresAt }` (a URL vence em 10 min; renove ao reabrir a arte)                                                             | 404 upload de outro usuário, 429                                                                                                                                           | decidido                                                                                                        |
| `uploads-delete` (#866)    | DELETE `/canvas/uploads/:id`                                       |                                             | 204                                                                                                                                    | 404 de outro usuário, 409 `CANVAS_UPLOAD_IN_USE` (citado por arte ou modelo), 429                                                                                          | decidido                                                                                                        |
| `uploads-file` (#866)      | GET `/canvas/uploads/:id/file?expires=&signature=`                 |                                             | binário (sem fixture de sucesso)                                                                                                       | 403 URL expirada, adulterada ou upload inexistente (mesma resposta), 429 (120/min)                                                                                         | decidido                                                                                                        |
| `ai-suggest` (#870)        | POST `/canvas/ai/suggest`                                          | `{ productId, format, variations }` (1 a 3) | 200 `{ variations: [{ document }] }` só `text` e `price_badge`, `aiGenerated: true`                                                    | 400 (corpo inválido ou nenhuma variação válida), 403 `CANVAS_AI_QUOTA` (cota mensal própria do canvas; plano com 0 recusa), 404 produto inexistente ou não aprovado, 429 (throttler da rota)                  | implementado; o texto usa só `{{titulo}}`, `{{preco}}`, `{{loja}}` (a IA nunca escreve preço, desconto ou link) |
| `exports-create` (#872)    | POST `/canvas/designs/:id/export`                                  |                                             | 202 `{ id, status: "queued" }`; 200 com o pedido em andamento da mesma arte                                                            | 404, 429 `CANVAS_EXPORT_BUSY` (3 em andamento) e do throttler                                                                                                              | implementado                                                                                                    |
| `exports-get` (#872)       | GET `/canvas/exports/:id`                                          |                                             | 200 `{ id, status }` (`queued`, `processing`, `done`, `failed`, `expired`); `done` traz `url` e `expiresAt`; `failed` traz `errorCode` | 404, 429                                                                                                                                                                   | implementado                                                                                                    |
| `templates-save` (#874)    | POST `/canvas/designs/:id/save-as-template`                        | `{ name? }`                                 | 201 modelo novo (cópia, `isTemplate: true`)                                                                                            | 404, 409 `CANVAS_TEMPLATE_LIMIT`, 429                                                                                                                                      | implementado                                                                                                    |
| `templates-list` (#874)    | GET `/canvas/templates?format=&page=&pageSize=`                    |                                             | 200 `{ items (com `document`), total, page, pageSize }` (página padrão 12, máx. 24)                                                    | 400 formato inválido, 429                                                                                                                                                  | implementado                                                                                                    |
| `templates-delete` (#874)  | DELETE `/canvas/templates/:id`                                     |                                             | 204                                                                                                                                    | 404 (modelo de outro usuário ou arte comum), 429                                                                                                                           | implementado                                                                                                    |
| `templates-use` (#874)     | POST `/canvas/templates/:id/use`                                   | `{ productId }`                             | 201 arte nova com as variáveis trocadas                                                                                                | 400 `CANVAS_TEMPLATE_VARIABLE_MISSING`, 400 `CANVAS_TEMPLATE_TEXT_TOO_LONG`, 403 `CANVAS_PLAN_LIMIT`, 404 (modelo ou produto), 429                                         | implementado                                                                                                    |

Notas:

- **D1 (413 x 400).** 413 é o corpo acima do limite do body-parser (`{ statusCode, message }`, sem `code`). 400
  `CANVAS_DOCUMENT_TOO_LARGE` é um documento acima de 256 KB que coube no parser. O front trata os dois como "documento
  grande demais".
- **D2 (o que o front pode usar).** O contrato é o status e, quando existir, o `code`; o texto de `message` é pt-BR mas
  pode mudar. Hoje só os erros de documento têm `code` (`CANVAS_DOCUMENT_INVALID`, `CANVAS_DOCUMENT_TOO_LARGE`) e vêm
  sem `statusCode` (é o corpo da `BadRequestException` com objeto, devolvido como está pelo filtro global). O 403 de limite
  do plano também tem `code` (`CANVAS_PLAN_LIMIT`, sem `statusCode`). O 429 vem do throttler global e não tem `code` (não existe `CANVAS_RATE_LIMITED`).
- **Lista sem documento (#864).** `GET /canvas/designs` devolve só o resumo de cada arte; o `document` vem em `GET /canvas/designs/:id`. Motivo: até 50 x 256 KB por resposta.
- **Body parser (#864).** Só o prefixo `/api/v1/canvas/designs` aceita corpo até `CANVAS_MAX_DOCUMENT_BYTES` + 16 KB
  (`config/canvas-body-parser.ts`); o resto da API segue com 100 KB. O Nest sobe com `bodyParser: false` e `main.ts` registra
  os parsers (inclusive o `rawBody` dos webhooks). Criar e duplicar: 10 por minuto (`default` e `api-key`).
- **404 igual para inexistente e de outro usuário** (BR-CANV-009): mesmo corpo, para não revelar que o id existe. Vale
  também para `uploadId` de outro usuário ao salvar arte (404, spec `canvas-uploads`).
- **429.** O corpo `ThrottlerException: Too Many Requests` das fixtures `429-throttled` NÃO foi verificado contra o
  pacote do throttler. O 403 do `ai-suggest` usa `code` `CANVAS_AI_QUOTA` e o texto real do `PlanAccessService`.
- **401.** Toda rota do canvas exige login (guard global): sem sessão válida a resposta é 401, comum a toda a API e
  por isso sem fixture própria.
- **Erros do `ValidationPipe`** (400 de query e corpo comuns) trazem `message` como lista de textos em inglês do
  class-validator; o front deve mostrar um texto próprio, não esse.
