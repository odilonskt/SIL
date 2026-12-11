import { Readable } from 'stream';

export const CANVAS_STORAGE = Symbol('CANVAS_STORAGE');

export interface CanvasStorage {
  /** Grava sem sobrescrever. */
  put(key: string, data: Buffer): Promise<void>;
  stream(key: string): Promise<Readable>;
  /** Idempotente: arquivo ausente não é erro. */
  delete(key: string): Promise<void>;
}
