# Canvas: criação de arte com IA (BR-CANV)

Arte para publicação (feed, stories, status) montada em camadas, com sugestão de IA, modelos e exportação em PNG.
Épico #680; back-end na change `add-canvas-backend` (`openspec/changes/add-canvas-backend/`). Texto da publicação:
[CONTENT.md](CONTENT.md). Cotas por plano: [SUBSCRIPTIONS_AND_PAYMENTS.md](SUBSCRIPTIONS_AND_PAYMENTS.md).

Código: `modules/canvas/` (contrato na #862, artes na #864, upload na #866). Modelos: `CanvasDesign` e `CanvasUpload` (existem), `CanvasExport` (planejado).
Contrato do documento: `docs/CANVAS_CONTRATO.md` (entregue na #862).

BR-CANV-001, 002, 003, 004, 007, 009, 010 e 011 estão implementadas (#862, #864, #866). BR-CANV-006 está implementada na parte do contrato
(#862); o `aiGenerated` forçado na IA (#870) segue planejado. As demais são planejadas.

## Regras

### BR-CANV-001 — Formatos fechados; largura e altura vêm do formato

- **Domínio:** Canvas · **Tipo:** técnica · **Status:** implementada (#862) · **Prioridade:** P0
- **Descrição:** formatos aceitos: `feed` 1080x1080, `stories` 1080x1920, `status` 1080x1920. `width` e `height` do
  documento vêm do formato; valor diferente é recusado com 400.
- **Onde no código:** `modules/canvas/canvas.constants.ts`, `dto/canvas-document.dto.ts`.
- **Teste:** `canvas-document.validator.spec.ts` (formato fora da lista; `feed` com 1080x1920 → 400).

### BR-CANV-002 — Tipos de camada e limite de camadas

- **Domínio:** Canvas · **Tipo:** técnica · **Status:** implementada (#862) · **Prioridade:** P0
- **Descrição:** tipos `image`, `text`, `price_badge`, `logo`; no máximo 30 camadas (`CANVAS_MAX_LAYERS`).
- **Onde no código:** `canvas.constants.ts`, `dto/canvas-document.dto.ts`.
- **Teste:** `canvas-document.validator.spec.ts` (31 camadas e tipo desconhecido → 400).

### BR-CANV-003 — Tamanho máximo do documento

- **Domínio:** Canvas · **Tipo:** técnica (proteção de infra) · **Status:** implementada (#862) · **Prioridade:** P0
- **Descrição:** o JSON do documento tem até 256 KB (`CANVAS_MAX_DOCUMENT_BYTES` = 256*1024 bytes). Acima disso, 400 com o
  código `CANVAS_DOCUMENT_TOO_LARGE`; a rota aceita corpo de pelo menos esse tamanho (o padrão do Express é 100 KB; #864).
- **Onde no código:** `canvas.constants.ts`, validador do documento.
- **Teste:** `canvas-document.validator.spec.ts` (documento de 256 KB + 1 byte recusado).

### BR-CANV-004 — Imagem e logo só por `uploadId`

- **Domínio:** Canvas · **Tipo:** segurança (SSRF, XSS, abuso) · **Status:** implementada (#862 contrato, #866 posse) · **Prioridade:** P0
- **Descrição:** camadas `image` e `logo` referenciam `uploadId` (UUID) de upload do próprio usuário; nunca `url`,
  `src` ou base64.
- **Onde no código:** `dto/canvas-layer.dto.ts`; `CanvasUploadsService.assertOwnedUploadIds` e `collectUploadIds` (`canvas-document.validator.ts`), chamados por `CanvasDesignsService` em criar, atualizar e duplicar (404 "Imagem não encontrada").
- **Teste:** `canvas-document.validator.spec.ts`; e2e (uploadId de outro usuário → 404/400).

### BR-CANV-005 — Variáveis do modelo só com dado real do produto

- **Domínio:** Canvas · **Tipo:** comercial (honestidade, CDC) · **Status:** implementada (#874) · **Prioridade:** P0
- **Descrição:** `{{titulo}}`, `{{preco}}`, `{{loja}}` são preenchidas só com dados reais: título e preço do produto
  aprovado do catálogo (preço maior que zero) e a loja do link de afiliado do próprio usuário (ver BR-CONT-001).
  Variável desconhecida permanece como texto literal. Variável conhecida sem dado (produto sem preço, sem link) recusa
  o uso com 400 `CANVAS_TEMPLATE_VARIABLE_MISSING`: nunca grava `{{preco}}` numa arte. O valor do produto vira texto
  puro de uma linha (controles e invisíveis removidos). Se o texto passa do limite da camada (280 texto, 40 selo), só o
  título é encurtado, com reticências; preço e loja nunca são cortados. Se nem assim cabe: 400
  `CANVAS_TEMPLATE_TEXT_TOO_LONG`. A loja é a do link de afiliado mais antigo do usuário para o produto. O resultado nunca é salvo no modelo: vira uma arte nova com o texto já trocado. É um sistema distinto
  das variáveis `{x}` dos templates de texto (BR-CONT-004).
- **Onde no código:** `modules/canvas/utils/resolve-template-variables.ts` (função pura, reutilizável pela exportação #872);
  `canvas-templates.service.ts` (`use`).
- **Teste:** `resolve-template-variables.spec.ts`; `canvas-templates.service.spec.ts`.

### BR-CANV-014 — Modelos são cópias do usuário, com teto

- **Domínio:** Canvas · **Tipo:** segurança (ownership) e técnica · **Status:** implementada (#874) · **Prioridade:** P1
- **Descrição:** salvar como modelo e usar um modelo sempre COPIAM: editar a arte não muda o modelo e usar o modelo
  não o altera. Modelo de outro usuário, ou arte de outro usuário, responde 404. Modelo não ocupa vaga de artes do plano
  (BR-CANV-011); usar um modelo ocupa, pois cria uma arte. Teto técnico de 100 modelos por usuário (409
  `CANVAS_TEMPLATE_LIMIT`; `DELETE /canvas/templates/:id` libera vaga), sem valor comercial, **a confirmar com o dono**. A lista de modelos leva o `document`
  (prévia da galeria), por isso a página é menor (padrão 12, máximo 24).
- **Onde no código:** `canvas-templates.service.ts`, `canvas-templates.controller.ts`.
- **Teste:** `canvas-templates.service.spec.ts`; e2e `canvas-templates.e2e-spec.ts`.

### BR-CANV-006 — `aiGenerated` por camada

- **Domínio:** Canvas · **Tipo:** transparência · **Status:** implementada (#862 contrato, #870 IA) · **Prioridade:** P1
- **Descrição:** `aiGenerated` é obrigatório em cada camada; o servidor força `true` em toda camada gerada por IA,
  ignorando o que o modelo de linguagem devolver (e recusa a saída em que o modelo tenta mandar `aiGenerated`, `id`,
  `zIndex`, `rotation` ou `opacity`).
- **Onde no código:** `dto/canvas-layer.dto.ts`; forçado em `utils/canvas-ai-layers.ts` (`buildDocumentFromAiOutput`), usado por `canvas-ai.service.ts`.
- **Teste:** `canvas-document.validator.spec.ts` (sem o campo → 400); `canvas-ai-layers.spec.ts`; `canvas-ai.service.spec.ts`.

### BR-CANV-007 — Propriedade desconhecida é recusada

- **Domínio:** Canvas · **Tipo:** segurança · **Status:** implementada (#862) · **Prioridade:** P0
- **Descrição:** o `ValidationPipe` global (`whitelist` e `forbidNonWhitelisted`) recusa propriedade fora do DTO, em
  qualquer nível do documento.
- **Onde no código:** DTOs aninhados com `@ValidateNested` e `@Type`.
- **Teste:** `canvas-document.validator.spec.ts` (propriedade extra na camada → 400).

### BR-CANV-008 — Saída da IA passa pelo mesmo DTO; IA não cria imagem nem logo

- **Domínio:** Canvas · **Tipo:** segurança (prompt injection) · **Status:** implementada (#870) · **Prioridade:** P0
- **Descrição:** o JSON devolvido pela IA é validado pelo mesmo DTO do documento (`parseCanvasDocument`), com uma
  nova tentativa se inválido (no máximo 2 chamadas por variação, nunca configurável). A IA só cria camadas `text` e
  `price_badge`; qualquer propriedade fora da lista do tipo (`url`, `src`, `uploadId`...) reprova a saída em vez de
  ser descartada em silêncio. Texto com link, preço ou desconto escritos à mão (`R$`, `99,90`, `50%`) ou variável
  desconhecida também reprova: o preço só aparece pela variável `{{preco}}` (BR-CANV-005). Ao modelo só vão nome e
  descrição do produto, sanitizados e delimitados como dado em `<produto>`, sem preço, link ou dado do usuário.
  Se nenhuma variação passar: 400 `Não foi possível gerar nenhuma variação válida`; o documento inválido nunca sai. Se a cota ou o provedor falharem no meio de um pedido com várias variações, as já geradas (e cobradas) são devolvidas; o erro só sobe quando não há nenhuma. As variações são geradas em sequência, de propósito: limita o custo por requisição.
- **Onde no código:** `canvas-ai.service.ts`, `utils/canvas-ai-layers.ts`, `canvas-ai.provider.ts` (única saída para o Gemini).
- **Teste:** `canvas-ai-layers.spec.ts`, `canvas-ai.service.spec.ts` (saída com `image`/`logo`, com `url` ou inválida duas vezes → erro); `canvas-ai.provider.spec.ts`.

### BR-CANV-009 — Arte e modelo pertencem ao usuário

- **Domínio:** Canvas · **Tipo:** segurança (ownership) · **Status:** implementada (#864) · **Prioridade:** P0
- **Descrição:** toda consulta usa `where: { id, userId, isTemplate: false }`; recurso de outro usuário responde 404.
- **Onde no código:** `canvas-designs.service.ts` (modelos: `canvas-templates.service.ts`, #874).
- **Teste:** `test/canvas.e2e-spec.ts` e `canvas-designs.service.spec.ts` (B contra A = 404 em ler, atualizar, duplicar e apagar).

### BR-CANV-010 — Upload de imagem

- **Domínio:** Canvas · **Tipo:** segurança · **Status:** implementada (#866) · **Prioridade:** P0
- **Descrição:** tipo real pelos bytes (só jpeg, png, webp; nunca SVG), até 10 MB, até 4096x4096;
  `rightsConfirmed` estritamente `"true"`, registrado com data; armazenamento privado (fora de `/uploads` público);
  acesso por URL assinada HMAC de 10 minutos (`GET /canvas/uploads/:id/url` renova). Teto técnico de 200 uploads por
  usuário (`CANVAS_MAX_UPLOADS_PER_USER`, 403 `CANVAS_UPLOAD_LIMIT`; **a confirmar com o dono**, sem valor comercial). Apagar upload em uso por arte ou modelo = 409 `CANVAS_UPLOAD_IN_USE`.
- **Onde no código:** `canvas-uploads.{controller,service}.ts`, `canvas-storage.ts`, `local-canvas-storage.ts`, `utils/image-dimensions.util.ts`, `utils/signed-url.util.ts`.
- **Teste:** `canvas-uploads.service.spec.ts`; e2e (SVG, 11 MB, 5000x5000, `rightsConfirmed` ausente).

### BR-CANV-011 — Limite de artes por plano

- **Domínio:** Canvas · **Tipo:** comercial (cota) · **Status:** implementada (#864) · **Prioridade:** P1
- **Descrição:** coluna opcional `Plan.maxCanvasDesigns` (`null` = sem limite), lida por `PlanAccessService`. Modelos não
  contam; usar um modelo conta como arte nova. Valores no seed (`prisma/seed.ts`, mapa em `prisma/plan-quotas.ts`), **confirmados pelo dono em 2026-12-14**: FREE 3; STARTER 20; PRO 100; BUSINESS 500; GRUPOS_START 20; GRUPOS_PLUS 50; GRUPOS_PRO 100; ENTERPRISE e GRUPOS_MASTER ilimitado.
- **Onde no código:** `shared/plan-access/plan-access.service.ts`, `canvas-designs.service.ts`.
- **Teste:** `canvas-designs.service.spec.ts` (limite atingido → 403 com `code` `CANVAS_PLAN_LIMIT`); `plan-access.service.spec.ts`; `test/canvas.e2e-spec.ts` (corrida: 1x201 + 1x403).

### BR-CANV-012 — Sugestão de IA do canvas com cota própria

- **Domínio:** Canvas · **Tipo:** comercial (cota) · **Status:** implementada (#870): cota em `PlanAccessService` e chamada no endpoint · **Prioridade:** P1
- **Descrição:** por decisão do dono em 2026-12-14, a sugestão de IA do canvas tem cota mensal própria (`Plan.maxCanvasAiSuggestionsPerMonth`, nulo = ilimitado, 0 = recusa), separada da IA de texto (BR-CONT-002); renova dia 1 (UTC), 403 `CANVAS_AI_QUOTA`. `POST /canvas/ai/suggest` reserva a sugestão com `reserveCanvasAiSuggestion` antes do modelo (confere e grava numa transação curta, sob `pg_advisory_xact_lock`, para duas requisições com uma vaga não passarem) e estorna se nada vier: **um pedido consome uma sugestão, qualquer que seja o número de variações (1 a 3)**; erro do provedor sem resultado, ou nenhuma variação válida, não consome. A chamada ao modelo fica fora da transação (não segura conexão do banco). Valores (seed): FREE 0; STARTER 40; PRO 150; BUSINESS 500; ENTERPRISE 1500; GRUPOS_START 80; GRUPOS_PLUS 120; GRUPOS_PRO 150; GRUPOS_MASTER 300.
- **Onde no código:** `canvas-ai.service.ts`, `content/ai-content.service.ts`.
- **Teste:** `plan-access.service.spec.ts` (limite exato, 0, nulo, virada de mês, recusa sem gravar); `canvas-ai.service.spec.ts` (cota esgotada → 403 sem chamar o modelo, reserva antes do modelo, estorno quando nada sai); `test/canvas-ai.e2e-spec.ts` (403 `CANVAS_AI_QUOTA`, 0 recusa, nulo ilimitado, corrida com uma vaga = 1 sucesso + 1 403).

### BR-CANV-013 — Exportação em PNG

- **Domínio:** Canvas · **Tipo:** técnica · **Status:** implementada (#872, #1054): fila, API, ciclo de vida e desenho (`@napi-rs/canvas`); pedido que vira `failed` apaga o PNG que tenha sido gravado (o commit de DONE pode falhar depois do arquivo salvo), e a varredura repete a exclusão do arquivo que falhou (a chave só sai da linha depois que o arquivo sai) · **Prioridade:** P1
- **Descrição:** `POST /canvas/designs/:id/export` cria um pedido (202) e enfileira (BullMQ, 1 job por vez por processo, 2 tentativas); se já há pedido recente em andamento da mesma arte, devolve o mesmo (200). Teto de 3 pedidos em andamento por usuário (429 `CANVAS_EXPORT_BUSY`). Só arte do próprio usuário (modelo não exporta; outro usuário = 404). O worker relê tudo do banco escopado pelo dono do pedido: arte, documento revalidado e imagens (só do armazenamento do SIL, nunca URL). PNG na dimensão do formato, de até 8 MB. `GET /canvas/exports/:id` devolve `queued`, `processing`, `done` (com `url` assinada e `expiresAt`), `failed` (com `errorCode` fixo, nunca a mensagem do erro) ou `expired`. O PNG e o link valem 10 minutos; depois o arquivo é apagado. Pedido sem andamento há mais de 5 minutos vira `failed` (`CANVAS_EXPORT_TIMEOUT`). O link usa assinatura com prefixo de domínio (um link de upload nunca vale como link de exportação). Fontes locais com licença OFL. Sem limite por plano por enquanto, só rate limit.
- **Desenho:** `napi-canvas-renderer.ts` (`@napi-rs/canvas`): fundo branco, camadas por `zIndex`, imagem (cover) e logo (contain) só a partir dos bytes do próprio usuário (nunca URL), texto com quebra por palavra e selo de preço que encolhe a fonte para caber. Fontes OFL lidas de `canvas/fonts/` (copiadas no build; o nome do arquivo começa pela família, ex. `OpenSans-Bold.ttf`; só famílias de `CANVAS_FONTS`). A biblioteca nativa é carregada no primeiro desenho: se não carregar na plataforma, o pedido termina em `CANVAS_RENDERER_UNAVAILABLE` e a API sobe normalmente; **enquanto os arquivos de fonte não entram no repositório, o texto sai na fonte padrão do sistema**. A imagem de produção instala só fontes OFL pelo apk, `font-inter` (família "Inter Variable") e `font-liberation` (Liberation Sans): sem fonte nenhuma o texto sumia do PNG. A família pedida também é procurada como "<família> Variable"; o fallback é Inter Variable, depois Liberation Sans. O selo encolhe pela largura e pela altura e, no limite, comprime na largura do selo (nunca vaza).
- **Onde no código:** `canvas-exports.service.ts`, `canvas-export.processor.ts`, `canvas-export-queue.service.ts`, `canvas-exports.controller.ts`, `canvas-renderer.ts`, `utils/canvas-export-link.util.ts`.
- **Teste:** `canvas-exports.service.spec.ts`, `canvas-export.processor.spec.ts`, `canvas-export-link.util.spec.ts`; e2e `canvas-export.e2e-spec.ts` (fila simulada em processo).

## Cartão de oferta (#177)

### BR-CANV-020 — Cartão só com dados oficiais, sem arquivo guardado

- **Regra:** o cartão (1:1 ou 9:16, claro ou escuro) usa só foto, nome e preço da API oficial; "De" e percentual só
  com desconto verificado (BR-CONT-013); QR para o link de afiliado; leva "link de afiliado". A foto só é buscada nas
  CDNs das lojas aceitas. Sem foto, preço ou API pública em https, o anúncio sai com a foto original.
- **Entrega:** URL assinada com 45 dias de validade; o PNG é desenhado quando aberto. Cota por plano: não há (só o
  limite global de requisições); definir é decisão do dono.
- **Evidência:** `modules/canvas/offer-card.service.ts` e spec.
