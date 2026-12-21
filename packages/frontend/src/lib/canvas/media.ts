import api from "@/lib/api";

/** Upload de imagem e exportação em PNG do canvas (rotas em `docs/CANVAS_CONTRATO.md`). Erros sobem como vieram. */

export interface CanvasUpload {
  id: string;
  width: number;
  height: number;
}

export type CanvasExportStatus = "queued" | "processing" | "done" | "failed" | "expired";

export interface CanvasExport {
  id: string;
  status: CanvasExportStatus;
  url?: string;
}

/** `rightsConfirmed` é a declaração de direitos de uso: o servidor recusa sem ela. */
export const uploadCanvasImage = async (file: File): Promise<CanvasUpload> => {
  const form = new FormData();
  form.append("file", file);
  form.append("rightsConfirmed", "true");
  return (await api.post<CanvasUpload>("/canvas/uploads", form)).data;
};

export const createCanvasExport = async (designId: string): Promise<CanvasExport> =>
  (await api.post<CanvasExport>(`/canvas/designs/${encodeURIComponent(designId)}/export`)).data;

export const getCanvasExport = async (exportId: string): Promise<CanvasExport> =>
  (await api.get<CanvasExport>(`/canvas/exports/${encodeURIComponent(exportId)}`)).data;

/** Só aceita link de download https:; qualquer outro esquema (javascript:, http:, data:) é descartado. */
export const safeExportUrl = (raw: string): string | null => {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};
