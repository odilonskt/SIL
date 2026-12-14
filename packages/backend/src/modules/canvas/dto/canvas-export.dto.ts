export type CanvasExportApiStatus = 'queued' | 'processing' | 'done' | 'failed' | 'expired';

export interface CanvasExportCreated {
  id: string;
  status: 'queued' | 'processing';
}

export interface CanvasExportResponse {
  id: string;
  status: CanvasExportApiStatus;
  /** Só em `done`. */
  url?: string;
  expiresAt?: string;
  /** Só em `failed`: código fixo, nunca a mensagem do erro. */
  errorCode?: string;
}
