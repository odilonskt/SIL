import api from "@/lib/api";

import { type CanvasDocument, type CanvasFormat, canvasDocumentSchema } from "./document";

/**
 * Cliente da API de artes do canvas (issue #865; rotas da #864 em `docs/CANVAS_CONTRATO.md`).
 *
 * Usa a instância `api` de `lib/api.ts` (cookie de sessão, timeout e redirecionamento no 401), como toda chamada ao
 * back. Os erros não são tratados aqui: sobem como vieram e a tela os classifica com `getCanvasErrorKind`.
 * Limite de artes, dono e validação são do servidor (BR-CANV-009, BR-CANV-011); o front só consome.
 */

/** Arte na lista: resumo, sem o documento (até 50 x 256 KB por página seria pesado demais). */
export interface CanvasDesignSummary {
  id: string;
  name: string;
  format: CanvasFormat;
  createdAt: string;
  updatedAt: string;
}

/** Arte completa, com o documento. */
export interface CanvasDesign extends CanvasDesignSummary {
  document: CanvasDocument;
}

export interface CanvasDesignPage {
  items: CanvasDesignSummary[];
  total: number;
  page: number;
  pageSize: number;
}

/** Filtro e página: o servidor filtra (page >= 1, pageSize de 1 a 50, padrão 20, mais recentes primeiro). */
export interface ListCanvasDesignsParams {
  format?: CanvasFormat;
  page?: number;
  pageSize?: number;
}

export interface CreateCanvasDesignInput {
  name: string;
  document: CanvasDocument;
}

/** Só o que mudou: o autosave pode mandar só o documento. */
export type UpdateCanvasDesignInput = Partial<CreateCanvasDesignInput>;

/** O servidor mandou uma arte com documento que o editor não sabe desenhar. */
export class CanvasInvalidResponseError extends Error {
  constructor() {
    super("A API do canvas devolveu um documento fora do contrato");
    this.name = "CanvasInvalidResponseError";
  }
}

/** Confere o documento antes de entregar a arte ao editor, para a tela mostrar um erro em vez de quebrar. */
function toCanvasDesign(data: CanvasDesign): CanvasDesign {
  const parsed = canvasDocumentSchema.safeParse(data.document);
  if (!parsed.success) {
    throw new CanvasInvalidResponseError();
  }
  return { ...data, document: parsed.data };
}

/** `encodeURIComponent`: um id com `/` ou `..` não pode mudar a rota chamada. */
function designPath(id: string): string {
  return `/canvas/designs/${encodeURIComponent(id)}`;
}

export const listCanvasDesigns = async (
  params: ListCanvasDesignsParams = {}
): Promise<CanvasDesignPage> =>
  (await api.get<CanvasDesignPage>("/canvas/designs", { params })).data;

export const getCanvasDesign = async (id: string): Promise<CanvasDesign> =>
  toCanvasDesign((await api.get<CanvasDesign>(designPath(id))).data);

export const createCanvasDesign = async (input: CreateCanvasDesignInput): Promise<CanvasDesign> =>
  toCanvasDesign((await api.post<CanvasDesign>("/canvas/designs", input)).data);

export const updateCanvasDesign = async (
  id: string,
  input: UpdateCanvasDesignInput
): Promise<CanvasDesign> =>
  toCanvasDesign((await api.patch<CanvasDesign>(designPath(id), input)).data);

export const duplicateCanvasDesign = async (id: string): Promise<CanvasDesign> =>
  toCanvasDesign((await api.post<CanvasDesign>(`${designPath(id)}/duplicate`)).data);

/** 204 sem corpo. Apagar arte não apaga as imagens dela (o upload tem rota própria). */
export const deleteCanvasDesign = async (id: string): Promise<void> => {
  await api.delete(designPath(id));
};
