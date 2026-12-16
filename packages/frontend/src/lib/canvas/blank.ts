import { CANVAS_FORMATS, type CanvasDocument, type CanvasFormat } from "./document";

/** Arte inicial de cada formato: título e preço como variáveis (o servidor troca pelos dados do produto). */
export function blankCanvasDocument(format: CanvasFormat): CanvasDocument {
  const { width, height } = CANVAS_FORMATS[format];
  const base = { rotation: 0, opacity: 1, aiGenerated: false, x: 60 };
  return {
    version: 1,
    format,
    width,
    height,
    layers: [
      {
        ...base,
        id: "titulo",
        type: "text",
        y: Math.round(height * 0.7),
        width: width - 120,
        height: 160,
        zIndex: 0,
        text: "{{titulo}}",
        fontFamily: "Inter",
        fontSize: 64,
        color: "#111111",
        align: "left",
      },
      {
        ...base,
        id: "preco",
        type: "price_badge",
        y: Math.round(height * 0.85),
        width: 360,
        height: 110,
        zIndex: 1,
        text: "{{preco}}",
        backgroundColor: "#E11D48",
        textColor: "#FFFFFF",
        fontFamily: "Montserrat",
        fontSize: 48,
      },
    ],
  };
}
