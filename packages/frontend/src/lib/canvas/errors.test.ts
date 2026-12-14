import { readdirSync, readFileSync } from "fs";
import { join } from "path";

import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";

import { type CanvasErrorKind, getCanvasErrorDetails, getCanvasErrorKind } from "./errors";

interface ApiMock {
  status: number;
  body: unknown;
}

const MOCKS_DIR = join(__dirname, "../../mocks/canvas/api");

/** Monta o erro que o axios lançaria para a resposta do mock. */
function axiosErrorFrom(mock: ApiMock): AxiosError {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  return new AxiosError("erro de teste", "ERR_BAD_RESPONSE", config, null, {
    status: mock.status,
    statusText: "",
    headers: {},
    config,
    data: mock.body,
  });
}

/** Todos os mocks de erro (status >= 400), como `designs-get/404-not-found`. */
function errorMocks(): Array<[string, ApiMock]> {
  return readdirSync(MOCKS_DIR).flatMap((operation) =>
    readdirSync(join(MOCKS_DIR, operation))
      .map((file): [string, ApiMock] => [
        `${operation}/${file.replace(".json", "")}`,
        JSON.parse(readFileSync(join(MOCKS_DIR, operation, file), "utf8")) as ApiMock,
      ])
      .filter(([, mock]) => mock.status >= 400)
  );
}

/**
 * Tipo esperado por cenário (nome do arquivo sem a operação). Um cenário novo nos mocks faz o teste falhar até
 * alguém decidir aqui como ele é tratado.
 */
const EXPECTED_KIND: Record<string, CanvasErrorKind> = {
  "400-invalid-document": "invalid_document",
  "400-too-large": "too_large",
  "413-payload-too-large": "too_large",
  "403-plan-limit": "plan_limit",
  "404-not-found": "not_found",
  "404-upload-not-found": "not_found",
  "429-throttled": "rate_limited",
  // 400 sem `code` (id ou filtro inválido, mensagem em inglês do ValidationPipe): erro genérico.
  "400-invalid-id": "unknown",
  "400-invalid-format": "unknown",
};

describe("getCanvasErrorKind", () => {
  it("existem mocks de erro para testar", () => {
    expect(errorMocks().length).toBeGreaterThan(10);
  });

  it.each(errorMocks())("classifica o mock %s", (name, mock) => {
    const scenario = name.split("/")[1];
    expect(Object.keys(EXPECTED_KIND)).toContain(scenario);
    expect(getCanvasErrorKind(axiosErrorFrom(mock))).toBe(EXPECTED_KIND[scenario]);
  });

  it("o code vale mais que o status", () => {
    const tooLarge = { status: 400, body: { code: "CANVAS_DOCUMENT_TOO_LARGE" } };
    expect(getCanvasErrorKind(axiosErrorFrom(tooLarge))).toBe("too_large");
  });

  it("code desconhecido cai no status", () => {
    const mock = { status: 429, body: { code: "OUTRO_CODE" } };
    expect(getCanvasErrorKind(axiosErrorFrom(mock))).toBe("rate_limited");
  });

  it("code com nome de propriedade herdada (toString) não é tratado como conhecido", () => {
    const mock = { status: 400, body: { code: "toString" } };
    expect(getCanvasErrorKind(axiosErrorFrom(mock))).toBe("unknown");
  });

  it("403 sem code não é limite do plano", () => {
    expect(getCanvasErrorKind(axiosErrorFrom({ status: 403, body: {} }))).toBe("unknown");
  });

  it("erro do servidor (5xx) e corpo vazio são unknown", () => {
    expect(getCanvasErrorKind(axiosErrorFrom({ status: 500, body: null }))).toBe("unknown");
    expect(getCanvasErrorKind(axiosErrorFrom({ status: 502, body: "<html>" }))).toBe("unknown");
  });

  it("sem resposta (rede ou tempo esgotado) é network", () => {
    expect(getCanvasErrorKind(new AxiosError("timeout", "ECONNABORTED"))).toBe("network");
  });

  it("erro que não é do axios é unknown", () => {
    expect(getCanvasErrorKind(new Error("outro"))).toBe("unknown");
    expect(getCanvasErrorKind(undefined)).toBe("unknown");
  });
});

describe("getCanvasErrorDetails", () => {
  it("lê os details do mock de documento inválido", () => {
    const mock = errorMocks().find(([name]) => name === "designs-create/400-invalid-document");
    expect(mock).toBeDefined();
    expect(getCanvasErrorDetails(axiosErrorFrom(mock![1]))).toEqual([
      { path: "format", layerIndex: null, field: "format", rules: ["isIn"] },
      { path: "width", layerIndex: null, field: "width", rules: ["canvasDimensionMatchesFormat"] },
    ]);
  });

  it("aponta a camada e o campo, inclusive o campo escondido (*)", () => {
    const mock = {
      status: 400,
      body: {
        code: "CANVAS_DOCUMENT_INVALID",
        details: [
          { path: "layers.2.text", rules: ["canvasPlainText"] },
          { path: "layers.0.*", rules: ["whitelistValidation"] },
        ],
      },
    };
    expect(getCanvasErrorDetails(axiosErrorFrom(mock))).toEqual([
      { path: "layers.2.text", layerIndex: 2, field: "text", rules: ["canvasPlainText"] },
      { path: "layers.0.*", layerIndex: 0, field: "*", rules: ["whitelistValidation"] },
    ]);
  });

  it("ignora item de details fora do formato", () => {
    const mock = {
      status: 400,
      body: {
        code: "CANVAS_DOCUMENT_INVALID",
        details: [null, { path: 1 }, { path: "x", rules: [] }],
      },
    };
    expect(getCanvasErrorDetails(axiosErrorFrom(mock))).toEqual([
      { path: "x", layerIndex: null, field: "x", rules: [] },
    ]);
  });

  it("devolve lista vazia para outros erros", () => {
    const tooLarge = { status: 400, body: { code: "CANVAS_DOCUMENT_TOO_LARGE", details: [] } };
    expect(getCanvasErrorDetails(axiosErrorFrom(tooLarge))).toEqual([]);
    expect(getCanvasErrorDetails(new Error("outro"))).toEqual([]);
  });
});
