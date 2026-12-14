import feedFixture from "@/mocks/canvas/documents/feed.json";
import statusFixture from "@/mocks/canvas/documents/status.json";
import storiesFixture from "@/mocks/canvas/documents/stories.json";

import {
  CANVAS_FORMATS,
  CANVAS_LAYER_TYPES,
  CANVAS_MAX_LAYERS,
  type CanvasDocument,
  canvasDocumentSchema,
} from "./document";

/**
 * Cópia funda da fixture, para cada teste poder mudar um campo sem afetar os outros.
 * JSON e não `structuredClone`: o jsdom do Jest não tem `structuredClone`, e o documento é só JSON.
 */
function feed(): CanvasDocument {
  return canvasDocumentSchema.parse(JSON.parse(JSON.stringify(feedFixture)));
}

/** Copia o objeto sem um campo, para testar camada com campo faltando. */
function withoutField(obj: object, field: string): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...obj };
  delete copy[field];
  return copy;
}

function isValid(doc: unknown): boolean {
  return canvasDocumentSchema.safeParse(doc).success;
}

describe("canvasDocumentSchema", () => {
  describe("fixtures compartilhadas com o back", () => {
    it.each([
      ["feed", feedFixture],
      ["stories", storiesFixture],
      ["status", statusFixture],
    ])("aceita a fixture %s", (_name, fixture) => {
      expect(isValid(fixture)).toBe(true);
    });

    it("as fixtures usam os 4 tipos de camada", () => {
      const types = new Set(
        [feedFixture, storiesFixture, statusFixture].flatMap((doc) =>
          doc.layers.map((layer) => layer.type)
        )
      );
      const byName = (a: string, b: string): number => a.localeCompare(b);
      expect([...types].sort(byName)).toEqual([...CANVAS_LAYER_TYPES].sort(byName));
    });
  });

  describe("documento", () => {
    it("recusa formato fora da lista", () => {
      expect(isValid({ ...feed(), format: "banner" })).toBe(false);
    });

    it("recusa largura ou altura que não batem com o formato", () => {
      expect(isValid({ ...feed(), width: 1920 })).toBe(false);
      expect(isValid({ ...feed(), format: "stories", height: 1080 })).toBe(false);
    });

    it("aceita stories com o tamanho do formato", () => {
      const { width, height } = CANVAS_FORMATS.stories;
      expect(isValid({ ...feed(), format: "stories", width, height })).toBe(true);
    });

    it("recusa versão diferente de 1", () => {
      expect(isValid({ ...feed(), version: 2 })).toBe(false);
    });

    it(`aceita ${CANVAS_MAX_LAYERS} camadas e recusa ${CANVAS_MAX_LAYERS + 1}`, () => {
      const base = feed().layers[2];
      const layers = (n: number): CanvasDocument["layers"] =>
        Array.from({ length: n }, (_, i) => ({ ...base, id: `camada-${i}` }));
      expect(isValid({ ...feed(), layers: layers(CANVAS_MAX_LAYERS) })).toBe(true);
      expect(isValid({ ...feed(), layers: layers(CANVAS_MAX_LAYERS + 1) })).toBe(false);
    });

    it("aceita documento sem camadas", () => {
      expect(isValid({ ...feed(), layers: [] })).toBe(true);
    });

    it("recusa id de camada repetido", () => {
      const doc = feed();
      doc.layers[1] = { ...doc.layers[1], id: doc.layers[0].id };
      expect(isValid(doc)).toBe(false);
    });

    it("recusa campo extra na raiz", () => {
      expect(isValid({ ...feed(), extra: 1 })).toBe(false);
    });
  });

  describe("camadas", () => {
    it("recusa tipo de camada desconhecido", () => {
      const doc = feed();
      expect(isValid({ ...doc, layers: [{ ...doc.layers[0], type: "video" }] })).toBe(false);
    });

    it("recusa imagem por URL em vez de uploadId", () => {
      const doc = feed();
      const porUrl = { ...doc.layers[0], url: "https://x.com/a.png" };
      expect(isValid({ ...doc, layers: [withoutField(porUrl, "uploadId")] })).toBe(false);
    });

    it("recusa uploadId que não é UUID", () => {
      const doc = feed();
      expect(isValid({ ...doc, layers: [{ ...doc.layers[0], uploadId: "123" }] })).toBe(false);
    });

    it("recusa camada sem aiGenerated ou com aiGenerated em texto", () => {
      const doc = feed();
      const layer = doc.layers[0];
      expect(isValid({ ...doc, layers: [withoutField(layer, "aiGenerated")] })).toBe(false);
      expect(isValid({ ...doc, layers: [{ ...layer, aiGenerated: "false" }] })).toBe(false);
    });

    it("recusa número em texto e número quebrado onde precisa ser inteiro", () => {
      const doc = feed();
      expect(isValid({ ...doc, layers: [{ ...doc.layers[0], x: "100" }] })).toBe(false);
      expect(isValid({ ...doc, layers: [{ ...doc.layers[0], x: 10.5 }] })).toBe(false);
    });

    it("recusa cor fora do formato #RRGGBB e fonte fora da lista", () => {
      const doc = feed();
      const text = doc.layers[2];
      expect(isValid({ ...doc, layers: [{ ...text, color: "red" }] })).toBe(false);
      expect(isValid({ ...doc, layers: [{ ...text, fontFamily: "Comic Sans" }] })).toBe(false);
    });

    it("recusa selo de preço com texto acima de 40 caracteres", () => {
      const doc = feed();
      expect(isValid({ ...doc, layers: [{ ...doc.layers[3], text: "R$ ".repeat(14) }] })).toBe(
        false
      );
    });
  });

  it("o tipo da camada é decidido pelo campo type", () => {
    const layer = feed().layers[2];
    // Dentro do if, o TypeScript sabe que é uma camada de texto e libera `fontSize`.
    if (layer.type === "text") {
      expect(layer.fontSize).toBe(64);
    } else {
      throw new Error("a camada 2 da fixture feed deveria ser texto");
    }
  });
});
