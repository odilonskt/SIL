import * as z from "zod";

/**
 * Contrato do documento do canvas no front (issue #863).
 *
 * Espelha o DTO do back (`packages/backend/src/modules/canvas/`, contrato em `docs/CANVAS_CONTRATO.md`,
 * regras BR-CANV-001 a 007). Este esquema confere só a FORMA do documento, para pegar bugs do front cedo;
 * quem decide o que é válido é o servidor. Por isso as defesas contra entrada hostil (texto invisível,
 * `__proto__`, orçamento de nós) ficam só no back e não são repetidas aqui.
 */

export const CANVAS_DOCUMENT_VERSION = 1;

/** Formatos fechados e o tamanho fixo de cada um, em pixels (BR-CANV-001). */
export const CANVAS_FORMATS = {
  feed: { width: 1080, height: 1080 },
  stories: { width: 1080, height: 1920 },
  status: { width: 1080, height: 1920 },
} as const;

export const CANVAS_FORMAT_NAMES = ["feed", "stories", "status"] as const;
export const CANVAS_LAYER_TYPES = ["image", "logo", "text", "price_badge"] as const;
export const CANVAS_FONTS = ["Inter", "Roboto", "Montserrat", "Open Sans"] as const;
export const CANVAS_ALIGNS = ["left", "center", "right"] as const;

export const CANVAS_MAX_LAYERS = 30;
/** Limite do documento inteiro em JSON UTF-8 (BR-CANV-003). O back recusa acima disso. */
export const CANVAS_MAX_DOCUMENT_BYTES = 256 * 1024;

const POSITION = { min: -3840, max: 3840 };
const SIZE = { min: 1, max: 3840 };
const ROTATION = { min: -360, max: 360 };
const Z_INDEX = { min: 0, max: 999 };
const FONT_SIZE = { min: 8, max: 400 };
const TEXT_MAX_LENGTH = 280;
const BADGE_TEXT_MAX_LENGTH = 40;
const LAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,36}$/;
const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const intBetween = (range: { min: number; max: number }): z.ZodInt =>
  z.int().min(range.min).max(range.max);
const color = z.string().regex(COLOR_PATTERN);

/** Campos comuns a toda camada. `z.strictObject` recusa campo extra, como o back (BR-CANV-007). */
const layerBase = {
  id: z.string().regex(LAYER_ID_PATTERN),
  x: intBetween(POSITION),
  y: intBetween(POSITION),
  width: intBetween(SIZE),
  height: intBetween(SIZE),
  rotation: z.number().min(ROTATION.min).max(ROTATION.max),
  opacity: z.number().min(0).max(1),
  zIndex: intBetween(Z_INDEX),
  aiGenerated: z.boolean(),
};

/** Imagem e logo só por `uploadId`, nunca por URL (BR-CANV-004). */
const imageLayerSchema = z.strictObject({
  ...layerBase,
  type: z.literal("image"),
  uploadId: z.guid(),
});

const logoLayerSchema = z.strictObject({
  ...layerBase,
  type: z.literal("logo"),
  uploadId: z.guid(),
});

const textLayerSchema = z.strictObject({
  ...layerBase,
  type: z.literal("text"),
  text: z.string().min(1).max(TEXT_MAX_LENGTH),
  fontFamily: z.enum(CANVAS_FONTS),
  fontSize: intBetween(FONT_SIZE),
  color,
  align: z.enum(CANVAS_ALIGNS),
});

const priceBadgeLayerSchema = z.strictObject({
  ...layerBase,
  type: z.literal("price_badge"),
  text: z.string().min(1).max(BADGE_TEXT_MAX_LENGTH),
  backgroundColor: color,
  textColor: color,
  fontFamily: z.enum(CANVAS_FONTS),
  fontSize: intBetween(FONT_SIZE),
});

/** O campo `type` decide qual dos 4 formatos de camada vale. */
export const canvasLayerSchema = z.discriminatedUnion("type", [
  imageLayerSchema,
  logoLayerSchema,
  textLayerSchema,
  priceBadgeLayerSchema,
]);

export const canvasDocumentSchema = z
  .strictObject({
    version: z.literal(CANVAS_DOCUMENT_VERSION),
    format: z.enum(CANVAS_FORMAT_NAMES),
    width: z.int(),
    height: z.int(),
    layers: z.array(canvasLayerSchema).max(CANVAS_MAX_LAYERS),
  })
  .superRefine((doc, ctx) => {
    // Largura e altura não são livres: vêm do formato (BR-CANV-001).
    const expected = CANVAS_FORMATS[doc.format];
    if (doc.width !== expected.width) {
      ctx.addIssue({ code: "custom", path: ["width"], message: "width não bate com o formato" });
    }
    if (doc.height !== expected.height) {
      ctx.addIssue({ code: "custom", path: ["height"], message: "height não bate com o formato" });
    }
    // O id da camada é único no documento (o editor usa o id para achar a camada).
    const seen = new Set<string>();
    doc.layers.forEach((layer, index) => {
      if (seen.has(layer.id)) {
        ctx.addIssue({ code: "custom", path: ["layers", index, "id"], message: "id repetido" });
      }
      seen.add(layer.id);
    });
  });

export type CanvasFormat = (typeof CANVAS_FORMAT_NAMES)[number];
export type CanvasLayerType = (typeof CANVAS_LAYER_TYPES)[number];
export type CanvasFont = (typeof CANVAS_FONTS)[number];
export type CanvasAlign = (typeof CANVAS_ALIGNS)[number];

export type CanvasLayer = z.infer<typeof canvasLayerSchema>;
export type CanvasImageLayer = z.infer<typeof imageLayerSchema>;
export type CanvasLogoLayer = z.infer<typeof logoLayerSchema>;
export type CanvasTextLayer = z.infer<typeof textLayerSchema>;
export type CanvasPriceBadgeLayer = z.infer<typeof priceBadgeLayerSchema>;
export type CanvasDocument = z.infer<typeof canvasDocumentSchema>;
