/* eslint-disable sonarjs/todo-tag -- TODO #855 marca onde o endpoint real do chat entra */
import { API_BASE_URL } from "@/lib/api";

import {
  chatAccessSchema,
  chatQuotaSchema,
  chatSourceSchema,
  chatStreamEventSchema,
  type ChatAccess,
  type ChatQuota,
  type ChatSource,
  type ChatStreamEvent,
} from "./contract";
import { demoAccess, demoConfirm, demoQuota, demoStream } from "./demo";

/** Único lugar com a URL do chat. TODO #855: confirmar o caminho quando o controller do chat existir. */
export const CHAT_STREAM_URL = `${API_BASE_URL}/chat/stream`;
export const CHAT_CONFIRM_URL = `${API_BASE_URL}/chat/actions`; // TODO #855
export const CHAT_ACCESS_URL = `${API_BASE_URL}/chat/access`; // TODO #855
export const CHAT_QUOTA_URL = `${API_BASE_URL}/chat/quota`; // TODO #855

/** Demo local: só liga com NEXT_PUBLIC_CHAT_MODE=demo (desligado por padrão, nunca em produção). */
export const isChatDemo = () => process.env.NEXT_PUBLIC_CHAT_MODE === "demo";

/** O contrato do stream não traz fontes; até o #855 decidir, o cliente aceita este evento extra. */
export type ChatClientEvent =
  | ChatStreamEvent
  | { type: "source"; source: ChatSource }
  /** 429 do servidor: segundos até poder enviar de novo (cabeçalho Retry-After). */
  | { type: "retry_after"; seconds: number };

export interface ChatClient {
  stream(text: string, signal: AbortSignal): AsyncIterable<ChatClientEvent>;
  quota(): Promise<ChatQuota | null>;
  /** Teste único e destino do upgrade, ambos decididos pelo servidor. */
  access(): Promise<ChatAccess | null>;
  confirm(actionId: string, decision: "confirm" | "cancel"): Promise<void>;
  feedback(turnId: string, value: "up" | "down"): Promise<void>;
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

const httpClient: ChatClient = {
  async *stream(text, signal) {
    const res = await fetch(CHAT_STREAM_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ text }),
      signal,
    });
    if (res.status === 429) {
      const seconds = Number(res.headers.get("Retry-After"));
      yield {
        type: "retry_after",
        seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 30,
      };
      return;
    }
    if (!res.ok || !res.body) {
      yield {
        type: "error",
        code: res.status === 401 ? "session_expired" : "http_error",
        message: "erro",
      };
      return;
    }
    yield* parseSse(res.body);
  },
  async quota() {
    const res = await fetch(CHAT_QUOTA_URL, { credentials: "include" });
    if (!res.ok) {
      return null;
    }
    const parsed = chatQuotaSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  },
  async access() {
    const res = await fetch(CHAT_ACCESS_URL, { credentials: "include" });
    if (!res.ok) {
      return null;
    }
    const parsed = chatAccessSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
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
};

const demoClient: ChatClient = {
  stream: demoStream,
  quota: demoQuota,
  access: demoAccess,
  confirm: demoConfirm,
  async feedback() {},
};

export const getChatClient = (): ChatClient => (isChatDemo() ? demoClient : httpClient);
