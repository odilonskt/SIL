export const CANVAS_DOCUMENT_VERSION = 1;

export const CANVAS_FORMATS = {
  feed: { width: 1080, height: 1080 },
  stories: { width: 1080, height: 1920 },
  status: { width: 1080, height: 1920 },
} as const;

export type CanvasFormat = keyof typeof CANVAS_FORMATS;
export const CANVAS_FORMAT_NAMES = Object.keys(CANVAS_FORMATS) as CanvasFormat[];

export const CANVAS_MAX_LAYERS = 30;
export const CANVAS_MAX_DOCUMENT_BYTES = 256 * 1024;

export const CANVAS_LAYER_TYPES = ['image', 'logo', 'text', 'price_badge'] as const;
export type CanvasLayerType = (typeof CANVAS_LAYER_TYPES)[number];

export const CANVAS_FONTS = ['Inter', 'Roboto', 'Montserrat', 'Open Sans'] as const;
export const CANVAS_ALIGNS = ['left', 'center', 'right'] as const;

// {{x}} do canvas é distinto de {x} dos templates (BR-CONT-004). Desconhecidas ficam como texto.
export const CANVAS_TEXT_VARIABLES = ['{{titulo}}', '{{preco}}', '{{loja}}'] as const;

// Orçamento da pré-checagem estrutural (roda antes de qualquer cópia/serialização do documento).
// Um documento válido tem ~20 chaves por camada: o teto cobre 30 camadas com folga e corta o resto cedo.
export const CANVAS_MAX_DEPTH = 4; // documento > layers > camada > valor
export const CANVAS_MAX_NODES = 2000;
// Chaves que nunca entram (poluição de protótipo); recusadas mesmo como propriedade própria vinda de JSON.parse.
export const CANVAS_FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype'] as const;

export const CANVAS_LAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,36}$/;
export const CANVAS_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export const CANVAS_POSITION_MIN = -3840;
export const CANVAS_POSITION_MAX = 3840;
export const CANVAS_SIZE_MIN = 1;
export const CANVAS_SIZE_MAX = 3840;
export const CANVAS_ROTATION_MIN = -360;
export const CANVAS_ROTATION_MAX = 360;
export const CANVAS_OPACITY_MIN = 0;
export const CANVAS_OPACITY_MAX = 1;
export const CANVAS_ZINDEX_MIN = 0;
export const CANVAS_ZINDEX_MAX = 999;
export const CANVAS_TEXT_MAX_LENGTH = 280;
export const CANVAS_BADGE_TEXT_MAX_LENGTH = 40;
export const CANVAS_FONT_SIZE_MIN = 8;
export const CANVAS_FONT_SIZE_MAX = 400;

export const CANVAS_TOO_LARGE_CODE = 'CANVAS_DOCUMENT_TOO_LARGE';
export const CANVAS_INVALID_CODE = 'CANVAS_DOCUMENT_INVALID';

export const CANVAS_DESIGN_NAME_MAX_LENGTH = 80;
export const CANVAS_DESIGN_NOT_FOUND_MESSAGE = 'Arte não encontrada';
export const CANVAS_PLAN_LIMIT_CODE = 'CANVAS_PLAN_LIMIT';
export const CANVAS_LIST_DEFAULT_PAGE_SIZE = 20;
export const CANVAS_LIST_MAX_PAGE_SIZE = 50;
// Teto de página: um skip astronômico (1e300) chegaria ao Prisma e viraria 500.
export const CANVAS_LIST_MAX_PAGE = 100_000;
// Folga do envelope JSON (`name`, chaves) sobre o documento no body parser das rotas de /canvas/designs.
export const CANVAS_BODY_ENVELOPE_BYTES = 16 * 1024;

// Upload de imagem (#866, BR-CANV-004).
export const CANVAS_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const CANVAS_UPLOAD_MAX_DIMENSION = 4096;
// Teto técnico por usuário (sem valor comercial; a confirmar com o dono): evita encher o disco.
export const CANVAS_MAX_UPLOADS_PER_USER = 200;
export const CANVAS_UPLOAD_LIMIT_CODE = 'CANVAS_UPLOAD_LIMIT';
export const CANVAS_UPLOAD_IN_USE_CODE = 'CANVAS_UPLOAD_IN_USE';
export const CANVAS_UPLOAD_NOT_FOUND_MESSAGE = 'Imagem não encontrada';
export const CANVAS_UPLOAD_LINK_INVALID_MESSAGE = 'Link inválido ou expirado';
export const CANVAS_UPLOAD_URL_TTL_SECONDS = 600;

// Modelos (#874, BR-CANV-005 e BR-CANV-014). Os modelos são do usuário e não contam na vaga de artes do plano.
export const CANVAS_TEMPLATE_NOT_FOUND_MESSAGE = 'Modelo não encontrado';
export const CANVAS_PRODUCT_NOT_FOUND_MESSAGE = 'Produto não encontrado';
// Teto técnico por usuário (sem valor comercial; a confirmar com o dono): cada modelo guarda até 256 KB de documento.
export const CANVAS_MAX_TEMPLATES_PER_USER = 100;
export const CANVAS_TEMPLATE_LIMIT_CODE = 'CANVAS_TEMPLATE_LIMIT';
export const CANVAS_TEMPLATE_VARIABLE_MISSING_CODE = 'CANVAS_TEMPLATE_VARIABLE_MISSING';
export const CANVAS_TEMPLATE_TEXT_TOO_LONG_CODE = 'CANVAS_TEMPLATE_TEXT_TOO_LONG';
// A lista de modelos leva o documento (a galeria mostra a prévia): página menor que a de artes.
export const CANVAS_TEMPLATES_DEFAULT_PAGE_SIZE = 12;
export const CANVAS_TEMPLATES_MAX_PAGE_SIZE = 24;

// Sugestão de layout por IA (#870, BR-CANV-006/008/012).
export const CANVAS_AI_MAX_VARIATIONS = 3;
export const CANVAS_AI_DEFAULT_VARIATIONS = 2;
// Camadas que a IA pode propor por variação (a arte ainda é editada pelo usuário depois).
// Transação aberta durante as chamadas ao modelo (cota atômica, BR-CANV-012): variações x tentativas x AI_TIMEOUT_MS + folga.
// Calculada com o AI_TIMEOUT_MS em uso (aceita até 120 s): um valor fixo cortava a transação antes da última chamada.
export const CANVAS_AI_TRANSACTION_SLACK_MS = 10_000;
export const canvasAiTransactionTimeoutMs = (aiTimeoutMs: number): number =>
  CANVAS_AI_MAX_VARIATIONS * CANVAS_AI_MAX_ATTEMPTS_PER_VARIATION * aiTimeoutMs +
  CANVAS_AI_TRANSACTION_SLACK_MS;
export const CANVAS_AI_MAX_LAYERS = 6;
// Limites do que o modelo recebe do produto (nome e descrição são texto de terceiros).
export const CANVAS_AI_PRODUCT_NAME_MAX_CHARS = 200;
export const CANVAS_AI_PRODUCT_DESCRIPTION_MAX_CHARS = 800;
// O JSON de camadas é maior que um texto promocional: teto próprio de saída do modelo.
export const CANVAS_AI_MAX_OUTPUT_TOKENS = 2048;
// Uma variação reprovada na validação é pedida de novo no máximo uma vez (2 chamadas no total, nunca configurável).
export const CANVAS_AI_MAX_ATTEMPTS_PER_VARIATION = 2;
export const CANVAS_AI_UNAVAILABLE_MESSAGE = 'Serviço de geração indisponível no momento';
export const CANVAS_AI_NO_VALID_VARIATION_MESSAGE =
  'Não foi possível gerar nenhuma variação válida para este produto. Tente novamente.';

// Exportação em PNG (#872, BR-CANV-013).
export const CANVAS_EXPORT_QUEUE = 'canvas-export';
export const CANVAS_EXPORT_MAX_BYTES = 8 * 1024 * 1024;
// O PNG pronto e o link assinado valem o mesmo tempo; depois o pedido vira EXPIRED e o arquivo é apagado.
export const CANVAS_EXPORT_TTL_SECONDS = 600;
// QUEUED/PROCESSING mais velho que isto é tratado como travado (worker caiu): não bloqueia um pedido novo. Folga larga
// sobre o pior caso de fila (1 render por vez) mais uma repetição, para não marcar como falho um pedido só demorado.
export const CANVAS_EXPORT_PENDING_MAX_AGE_SECONDS = 900;
// Teto de pedidos em andamento por usuário (custo de CPU do render): acima disso, 429.
export const CANVAS_EXPORT_MAX_PENDING_PER_USER = 3;
export const CANVAS_EXPORT_ATTEMPTS = 2;
export const CANVAS_EXPORT_NOT_FOUND_MESSAGE = 'Exportação não encontrada';
export const CANVAS_EXPORT_BUSY_CODE = 'CANVAS_EXPORT_BUSY';
// Códigos fixos gravados em CanvasExport.errorCode (nunca a mensagem de um erro).
export const CANVAS_EXPORT_ERROR_CODES = {
  rendererUnavailable: 'CANVAS_RENDERER_UNAVAILABLE',
  renderFailed: 'CANVAS_EXPORT_RENDER_FAILED',
  tooLarge: 'CANVAS_EXPORT_TOO_LARGE',
  imageMissing: 'CANVAS_EXPORT_IMAGE_MISSING',
  designGone: 'CANVAS_EXPORT_DESIGN_GONE',
  documentInvalid: 'CANVAS_EXPORT_DOCUMENT_INVALID',
  enqueueFailed: 'CANVAS_EXPORT_ENQUEUE_FAILED',
  timeout: 'CANVAS_EXPORT_TIMEOUT',
} as const;
// Varredura periódica: apaga o PNG de quem não consultou depois de vencer e limpa pedidos velhos do banco.
export const CANVAS_EXPORT_SWEEP_EVERY_MS = 5 * 60_000;
export const CANVAS_EXPORT_SWEEP_BATCH = 100;
export const CANVAS_EXPORT_ROW_RETENTION_MS = 24 * 60 * 60_000;
