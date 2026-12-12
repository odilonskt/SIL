import { readFileSync } from "fs";
import { join } from "path";
import { ReadableStream as NodeReadableStream } from "stream/web";
import { TextDecoder as NodeTextDecoder } from "util";

import { CHAT_MESSAGES_URL, CHAT_STATE_URL, httpClient, parseSse } from "./client";
import { chatAccessSchema, chatMessageSchema, chatStreamEventSchema } from "./contract";
import { chatReducer, initialChatState, type ChatState } from "./reducer";

const fixture = JSON.parse(
  readFileSync(
    join(
      __dirname,
      "../../../../backend/src/modules/chatbot/contract/fixtures/conversation.fixture.json"
    ),
    "utf-8"
  )
) as { messages: unknown[]; stream: unknown[] };

const run = (s: ChatState, ...events: unknown[]) =>
  events.reduce<ChatState>(
    (acc, e) => chatReducer(acc, { type: "event", event: chatStreamEventSchema.parse(e) }),
    s
  );

describe("contrato espelhado", () => {
  it("aceita a fixture do backend", () => {
    fixture.messages.forEach((m) => expect(chatMessageSchema.safeParse(m).success).toBe(true));
    fixture.stream.forEach((e) => expect(chatStreamEventSchema.safeParse(e).success).toBe(true));
  });

  it("recusa evento desconhecido", () => {
    expect(chatStreamEventSchema.safeParse({ type: "html", delta: "<b>" }).success).toBe(false);
  });
});

describe("chatReducer", () => {
  const sent = chatReducer(initialChatState, { type: "send", id: "u-1", text: "oi" });

  it("pensando depois de enviar", () => {
    expect(sent.status).toBe("thinking");
  });

  it("junta o stream: passos, texto, ação proposta, fim e cota", () => {
    const withQuota = chatReducer(sent, { type: "quota", quota: { limit: 10, used: 3 } });
    const done = run(withQuota, ...fixture.stream);
    const reply = done.turns.at(-1)!;
    expect(reply.text).toBe("Encontrei opções. ");
    expect(reply.steps).toEqual([{ name: "pesquisar_produto", status: "done" }]);
    expect(reply.actions[0]).toMatchObject({ tool: "gerar_anuncio", status: "pending" });
    expect(done.status).toBe("idle");
    expect(done.quota?.used).toBe(4);
  });

  it("erro guarda só o código e retry descarta a resposta parcial", () => {
    const failed = run(
      sent,
      { type: "text", delta: "par" },
      { type: "error", code: "x", message: "m" }
    );
    expect(failed).toMatchObject({ status: "error", errorCode: "x" });
    const retried = chatReducer(failed, { type: "retry" });
    expect(retried.turns).toHaveLength(1);
    expect(retried.status).toBe("thinking");
  });
});

describe("chatAccessSchema", () => {
  const ok = { trial: { used: true }, upgrade: { planName: "P", href: "/settings" } };
  it("aceita link relativo e recusa externo ou protocolo-relativo", () => {
    expect(chatAccessSchema.safeParse(ok).success).toBe(true);
    for (const href of ["https://x.com", "//x.com", "javascript:alert(1)"]) {
      expect(chatAccessSchema.safeParse({ ...ok, upgrade: { planName: "P", href } }).success).toBe(
        false
      );
    }
  });
});

describe("parseSse", () => {
  beforeAll(() => {
    Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
  });
  // jsdom não tem ReadableStream; o do Node serve (cast só no teste).
  const stream = (...chunks: string[]): ReadableStream<Uint8Array> =>
    new NodeReadableStream<Uint8Array>({
      start(c) {
        chunks.forEach((x) => c.enqueue(new Uint8Array(Buffer.from(x))));
        c.close();
      },
    }) as unknown as ReadableStream<Uint8Array>;
  const collect = async (body: ReadableStream<Uint8Array>) => {
    const out: unknown[] = [];
    try {
      for await (const e of parseSse(body)) {
        out.push(e);
      }
    } catch (e) {
      out.push((e as Error).message);
    }
    return out;
  };

  it("entrega os eventos válidos antes de um frame com JSON inválido", async () => {
    const out = await collect(
      stream('data: {"type":"text","delta":"oi"}\n\n', "data: {quebrado\n\n")
    );
    expect(out).toEqual([{ type: "text", delta: "oi" }, "invalid_event"]);
  });
});

describe("httpClient (endpoints reais do backend)", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    Object.assign(globalThis, { fetch: fetchMock });
  });
  const res = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
    status,
    ok: status < 400,
    headers: { get: (k: string) => headers[k] ?? null },
    json: () => Promise.resolve(body),
  });
  const first = async (text = "oi") => {
    for await (const e of httpClient.stream(text, new AbortController().signal)) {
      return e;
    }
  };

  it("usa /api/v1/chatbot e o cookie de sessão", async () => {
    fetchMock.mockResolvedValue(res(500, {}));
    await first();
    expect(CHAT_MESSAGES_URL).toMatch(/\/api\/v1\/chatbot\/messages$/);
    expect(fetchMock).toHaveBeenCalledWith(
      CHAT_MESSAGES_URL,
      expect.objectContaining({ method: "POST", credentials: "include" })
    );
  });

  it("429 RATE_LIMITED vira espera com o Retry-After", async () => {
    fetchMock.mockResolvedValue(
      res(429, { statusCode: 429, code: "RATE_LIMITED", retryAfter: 20 }, { "Retry-After": "20" })
    );
    expect(await first()).toEqual({ type: "retry_after", seconds: 20 });
  });

  it("429 QUOTA_EXCEEDED vira erro de cota, não espera", async () => {
    fetchMock.mockResolvedValue(res(429, { statusCode: 429, code: "QUOTA_EXCEEDED" }));
    expect(await first()).toMatchObject({ type: "error", code: "QUOTA_EXCEEDED" });
  });

  it("401 vira sessão expirada e 503 mantém o código do servidor", async () => {
    fetchMock.mockResolvedValueOnce(res(401, {}));
    expect(await first()).toMatchObject({ code: "session_expired" });
    fetchMock.mockResolvedValueOnce(res(503, { code: "QUOTA_UNAVAILABLE" }));
    expect(await first()).toMatchObject({ code: "QUOTA_UNAVAILABLE" });
  });

  it("GET /chatbot/state é uma chamada só e vira cota + acesso", async () => {
    fetchMock.mockResolvedValue(
      res(200, {
        quota: { used: 3, limit: 10, resetsAt: "2026-12-12T03:00:00.000Z" },
        trial: { used: false },
        upgrade: { planName: null, href: "/precos" },
      })
    );
    const st = await httpClient.state();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(CHAT_STATE_URL, expect.anything());
    expect(st.quota?.used).toBe(3);
    expect(st.access?.upgrade.href).toBe("/precos");
  });

  it("stream com evento source é aceito", async () => {
    const src = { type: "source", source: { kind: "product", id: "p1", label: "Fone" } };
    const body = new NodeReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(Buffer.from(`data: ${JSON.stringify(src)}\n\n`)));
        c.close();
      },
    }) as unknown as ReadableStream<Uint8Array>;
    const out: unknown[] = [];
    Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
    for await (const e of parseSse(body)) {
      out.push(e);
    }
    expect(out).toEqual([src]);
  });
});
