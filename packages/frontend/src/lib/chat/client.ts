/* eslint-disable sonarjs/todo-tag -- TODO #855 marca onde o endpoint real do chat entra */
import { API_BASE_URL } from "@/lib/api";

import {
  chatAccessSchema,
  chatQuotaSchema,
  chatSourceSchema,
  QUOTA_ERROR_CODE,
  chatStreamEventSchema,
  type ChatAccess,
  type ChatFeedback,
  type ChatFunnel,
  type ChatPromo,
  type PromoResult,
  type ChatQuota,
  type ChatSource,
  type ChatStreamEvent,
} from "./contract";
import { demoConfirm, demoPublish, demoState, demoStream } from "./demo";

/** Único lugar com as URLs do chat (mesmo prefixo e cookie de sessão do `lib/api.ts`). */
const CHAT_BASE = `${API_BASE_URL}/api/v1/chatbot`;
export const CHAT_MESSAGES_URL = `${CHAT_BASE}/messages`;
export const CHAT_STATE_URL = `${CHAT_BASE}/state`;
export const CHAT_CONFIRM_URL = `${CHAT_BASE}/actions`; // TODO #855: o backend ainda não tem confirmar ação

/** Demo local: só liga com NEXT_PUBLIC_CHAT_MODE=demo (desligado por padrão, nunca em produção). */
export const isChatDemo = () => process.env.NEXT_PUBLIC_CHAT_MODE === "demo";

/** O contrato do stream não traz fontes; até o #855 decidir, o cliente aceita este evento extra. */
export type ChatClientEvent =
  | ChatStreamEvent
  | { type: "source"; source: ChatSource }
  /** Extensões só do demo até #946 decidir (funil #889 e roteiro Divulgar #893). */
  | { type: "funnel"; funnel: ChatFunnel }
  | { type: "promo"; promo: ChatPromo }
  /** 429 do servidor: segundos até poder enviar de novo (cabeçalho Retry-After). */
  | { type: "retry_after"; seconds: number };

export interface ChatState {
  quota: ChatQuota | null;
  /** Teste único e destino do upgrade, ambos decididos pelo servidor. */
  access: ChatAccess | null;
}

export interface ChatClient {
  stream(text: string, signal: AbortSignal): AsyncIterable<ChatClientEvent>;
  /** Uma única chamada (GET /chatbot/state) devolve cota e acesso. */
  state(): Promise<ChatState>;
  /** Sem endpoint real de confirmar ação ainda: só o demo mostra Confirmar/Cancelar. */
  readonly canConfirm: boolean;
  confirm(actionId: string, decision: "confirm" | "cancel"): Promise<void>;
  feedback(turnId: string, feedback: ChatFeedback): Promise<void>;
  /** Desfaz uma ação já confirmada (#887, BR-CHAT-004). */
  undo(actionId: string): Promise<void>;
  /** Envia ou agenda o roteiro; devolve o resultado de cada destino (#893). */
  publish(
    promoId: string,
    destinationIds: string[],
    mode: "now" | "schedule",
    text: string
  ): Promise<PromoResult[]>;
}

/** Lê `data: {json}` do SSE e valida cada evento; evento fora do contrato vira erro genérico. */
export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatClientEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      return;
    }
    buf += decoder.decode(value, { stream: true });
    const frames = buf.split("\n\n");
    buf = frames.pop() ?? "";
    for (const frame of frames) {
      const line = frame.split("\n").find((l) => l.startsWith("data:"));
      if (!line) {
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(line.slice(5));
      } catch {
        throw new Error("invalid_event");
      }
      const source = chatSourceSchema.safeParse((json as { source?: unknown })?.source);
      if ((json as { type?: unknown })?.type === "source" && source.success) {
        yield { type: "source", source: source.data };
        continue;
      }
      const parsed = chatStreamEventSchema.safeParse(json);
      if (!parsed.success) {
        throw new Error("invalid_event");
      }
      yield parsed.data;
    }
  }
}

/** Corpo de erro do backend: { statusCode, code?, message, retryAfter? }. */
async function errorBody(res: Response): Promise<{ code?: string; retryAfter?: number }> {
  try {
    const b = (await res.json()) as { code?: unknown; retryAfter?: unknown };
    return {
      code: typeof b.code === "string" ? b.code : undefined,
      retryAfter: typeof b.retryAfter === "number" ? b.retryAfter : undefined,
    };
  } catch {
    return {};
  }
}

export const httpClient: ChatClient = {
  canConfirm: false,
  async *stream(text, signal) {
    const res = await fetch(CHAT_MESSAGES_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ text }),
      signal,
    });
    if (res.status === 429) {
      const body = await errorBody(res);
      if (body.code === QUOTA_ERROR_CODE) {
        yield { type: "error", code: QUOTA_ERROR_CODE, message: "quota" };
        return;
      }
      const header = Number(res.headers.get("Retry-After"));
      const seconds = [header, body.retryAfter].find((n) => Number.isFinite(n) && (n ?? 0) > 0);
      yield { type: "retry_after", seconds: seconds ?? 30 };
      return;
    }
    if (!res.ok || !res.body) {
      const { code } = await errorBody(res);
      yield {
        type: "error",
        code: res.status === 401 ? "session_expired" : (code ?? "http_error"),
        message: "erro",
      };
      return;
    }
    yield* parseSse(res.body);
  },
  async state() {
    const res = await fetch(CHAT_STATE_URL, { credentials: "include" });
    if (!res.ok) {
      return { quota: null, access: null };
    }
    const json = (await res.json()) as { quota?: unknown; trial?: unknown; upgrade?: unknown };
    const quota = chatQuotaSchema.safeParse(json.quota);
    const access = chatAccessSchema.safeParse({ trial: json.trial, upgrade: json.upgrade });
    return {
      quota: quota.success ? quota.data : null,
      access: access.success ? access.data : null,
    };
  },
  async confirm(actionId, decision) {
    const res = await fetch(`${CHAT_CONFIRM_URL}/${encodeURIComponent(actionId)}/${decision}`, {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) {
      throw new Error("confirm_failed");
    }
  },
  async feedback() {
    // TODO #855: sem endpoint de feedback ainda; não inventamos um.
  },
  undo() {
    return Promise.reject(new Error("undo_unavailable")); // TODO #855
  },
  publish() {
    return Promise.reject(new Error("publish_unavailable")); // TODO #855
  },
};

const demoClient: ChatClient = {
  stream: demoStream,
  canConfirm: true,
  state: demoState,
  confirm: demoConfirm,
  async feedback() {},
  undo: demoConfirm,
  publish: demoPublish,
};

export const getChatClient = (): ChatClient => (isChatDemo() ? demoClient : httpClient);
