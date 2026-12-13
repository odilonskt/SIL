import { isAxiosError } from "axios";

/**
 * Erros da API do canvas (issue #865, contrato em `docs/CANVAS_CONTRATO.md`, notas D1 e D2).
 *
 * O contrato é o `status` e, quando existe, o `code`. O texto de `message` nunca é mostrado ao usuário: ele pode
 * mudar e, nos 400 do ValidationPipe e no 429, vem em inglês. A tela converte o tipo abaixo num texto de
 * `messages/*.json`, no idioma do usuário.
 */
export type CanvasErrorKind =
  | "invalid_document" // 400 CANVAS_DOCUMENT_INVALID: o documento não segue o contrato
  | "too_large" // 400 CANVAS_DOCUMENT_TOO_LARGE ou 413: documento grande demais
  | "plan_limit" // 403 CANVAS_PLAN_LIMIT: limite de artes do plano
  | "not_found" // 404: arte ou imagem inexistente ou de outro usuário (mesma resposta, BR-CANV-009)
  | "rate_limited" // 429: muitas requisições
  | "network" // sem resposta: rede caiu ou tempo esgotado
  | "unknown"; // qualquer outro caso (5xx, 400 sem code...)

const KIND_BY_CODE: Record<string, CanvasErrorKind> = {
  CANVAS_DOCUMENT_INVALID: "invalid_document",
  CANVAS_DOCUMENT_TOO_LARGE: "too_large",
  CANVAS_PLAN_LIMIT: "plan_limit",
};

const KIND_BY_STATUS: Record<number, CanvasErrorKind> = {
  404: "not_found",
  413: "too_large",
  429: "rate_limited",
};

/** Lê um campo do corpo da resposta sem confiar no formato dele. */
function readBodyField(body: unknown, field: string): unknown {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  return (body as Record<string, unknown>)[field];
}

/**
 * Classifica qualquer erro de uma chamada da API do canvas.
 * Ordem: sem resposta -> `code` conhecido -> `status` -> `unknown`. O `code` vem antes do `status` porque dois
 * erros com o mesmo status (400) podem ser coisas diferentes (documento inválido x grande demais).
 */
export function getCanvasErrorKind(error: unknown): CanvasErrorKind {
  if (!isAxiosError(error)) {
    return "unknown";
  }
  if (!error.response) {
    return "network";
  }
  const code = readBodyField(error.response.data, "code");
  // `Object.hasOwn` e não `in`: o `in` também acha chaves herdadas, e `code: "toString"` devolveria uma função.
  if (typeof code === "string" && Object.hasOwn(KIND_BY_CODE, code)) {
    return KIND_BY_CODE[code];
  }
  return KIND_BY_STATUS[error.response.status] ?? "unknown";
}

/** Um problema apontado pelo servidor num documento inválido. */
export interface CanvasErrorDetail {
  /** Caminho como o servidor mandou, ex.: `layers.2.text` ou `format`. */
  path: string;
  /** Índice da camada com problema (0 = primeira), ou `null` se o problema é no documento. */
  layerIndex: number | null;
  /** Campo com problema, ex.: `text`. `*` quando o servidor esconde o nome (propriedade desconhecida). */
  field: string;
  /** Nomes das regras que falharam, ex.: `["isIn"]`. */
  rules: string[];
}

const LAYER_PATH = /^layers\.(\d+)\.(.+)$/;

function toDetail(item: unknown): CanvasErrorDetail | null {
  const path = readBodyField(item, "path");
  const rules = readBodyField(item, "rules");
  if (typeof path !== "string" || !Array.isArray(rules)) {
    return null;
  }
  const textRules = rules.filter((rule): rule is string => typeof rule === "string");
  const layerMatch = LAYER_PATH.exec(path);
  if (layerMatch) {
    return { path, layerIndex: Number(layerMatch[1]), field: layerMatch[2], rules: textRules };
  }
  return { path, layerIndex: null, field: path, rules: textRules };
}

/**
 * Erros por campo de um 400 `CANVAS_DOCUMENT_INVALID`, para o editor destacar a camada com problema.
 * Devolve lista vazia para qualquer outro erro, ou quando o servidor não mandou `details`.
 */
export function getCanvasErrorDetails(error: unknown): CanvasErrorDetail[] {
  if (getCanvasErrorKind(error) !== "invalid_document" || !isAxiosError(error)) {
    return [];
  }
  const details = readBodyField(error.response?.data, "details");
  if (!Array.isArray(details)) {
    return [];
  }
  return details.map(toDetail).filter((detail): detail is CanvasErrorDetail => detail !== null);
}
