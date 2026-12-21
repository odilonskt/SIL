import { readFileSync } from "fs";
import { join } from "path";
import { ReadableStream as NodeReadableStream } from "stream/web";
import { TextDecoder as NodeTextDecoder } from "util";

import { CHAT_MESSAGES_URL, CHAT_STATE_URL, httpClient, parseSse } from "./client";
import {
  chatAccessSchema,
  chatFeedbackSchema,
  chatFunnelSchema,
  chatMessageSchema,
  chatSourceSchema,
  chatStreamEventSchema,
  FUNNEL_STAGES,
  MONTHLY_QUOTA_ERROR_CODE,
  QUOTA_ERROR_CODE,
} from "./contract";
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

  it("cota mensal esgotada solta o bloqueio quando a cota relida tem espaço, e só então", () => {
    const blocked = chatReducer(sent, { type: "failed", code: MONTHLY_QUOTA_ERROR_CODE });
    const still = chatReducer(blocked, { type: "quota", quota: { limit: 10, used: 10 } });
    expect(still.errorCode).toBe(MONTHLY_QUOTA_ERROR_CODE);
    const freed = chatReducer(blocked, { type: "quota", quota: { limit: 10, used: 0 } });
    expect(freed).toMatchObject({ errorCode: null, status: "idle" });
  });

  it("teto técnico (CHAT_QUOTA_EXCEEDED) não é liberado pela cota mensal relida", () => {
    const blocked = chatReducer(sent, { type: "failed", code: QUOTA_ERROR_CODE });
    const after = chatReducer(blocked, { type: "quota", quota: null });
    expect(after.errorCode).toBe(QUOTA_ERROR_CODE);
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

  it("429 CHAT_QUOTA_EXCEEDED (código do backend) vira erro de cota, não espera", async () => {
    fetchMock.mockResolvedValue(res(429, { statusCode: 429, code: "CHAT_QUOTA_EXCEEDED" }));
    expect(await first()).toMatchObject({ type: "error", code: "CHAT_QUOTA_EXCEEDED" });
  });

  it("429 CHAT_BUDGET_EXHAUSTED é erro próprio (orçamento global), não cota da pessoa nem espera", async () => {
    fetchMock.mockResolvedValue(res(429, { statusCode: 429, code: "CHAT_BUDGET_EXHAUSTED" }));
    expect(await first()).toMatchObject({ type: "error", code: "CHAT_BUDGET_EXHAUSTED" });
  });

  it("403 CHAT_MONTHLY_QUOTA (cota mensal do plano) chega com o código da cota mensal", async () => {
    fetchMock.mockResolvedValue(res(403, { statusCode: 403, code: "CHAT_MONTHLY_QUOTA" }));
    expect(await first()).toMatchObject({ type: "error", code: MONTHLY_QUOTA_ERROR_CODE });
  });

  it("GET /chatbot/state com falha rejeita (falha não é cota liberada)", async () => {
    fetchMock.mockResolvedValue(res(500, {}));
    await expect(httpClient.state()).rejects.toThrow();
  });

  it("guarda a conversa do cabeçalho e manda na próxima mensagem; reset começa outra", async () => {
    Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const sse = () =>
      new NodeReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new Uint8Array(Buffer.from('data: {"type":"end"}\n\n')));
          c.close();
        },
      }) as unknown as ReadableStream<Uint8Array>;
    const ok = () => ({ ...res(200, {}, { "X-Chat-Conversation-Id": id }), body: sse() });
    fetchMock.mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok());
    httpClient.resetConversation?.();
    await first("primeira");
    await first("segunda");
    const calls = fetchMock.mock.calls as [string, { body: string }][];
    const bodies = calls.map((c) => JSON.parse(c[1].body) as unknown);
    expect(bodies[0]).toEqual({ text: "primeira" });
    expect(bodies[1]).toEqual({ text: "segunda", conversationId: id });
    httpClient.resetConversation?.();
    await first("nova");
    expect(JSON.parse(calls[2][1].body) as unknown).toEqual({
      text: "nova",
    });
  });

  it("confirmar e desfazer chamam as rotas de ação do backend", async () => {
    fetchMock.mockResolvedValue(res(200, {}));
    expect(httpClient.canConfirm).toBe(true);
    await httpClient.confirm("a1", "confirm");
    await httpClient.undo("a1");
    const urls = (fetchMock.mock.calls as [string][]).map((c) => c[0]);
    expect(urls).toEqual([
      expect.stringMatching(/\/chatbot\/actions\/a1\/confirm$/),
      expect.stringMatching(/\/chatbot\/actions\/a1\/undo$/),
    ]);
    fetchMock.mockResolvedValue(res(409, {}));
    await expect(httpClient.undo("a1")).rejects.toThrow("undo_failed");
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

  it("evento sources do backend vira um source por fonte (antes quebrava o stream)", async () => {
    const backend = {
      type: "sources",
      sources: [
        { kind: "product", id: "p1", label: "Fone" },
        { kind: "link", id: "l1", label: "Link do fone" },
      ],
    };
    const body = new NodeReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(Buffer.from(`data: ${JSON.stringify(backend)}\n\n`)));
        c.enqueue(new Uint8Array(Buffer.from('data: {"type":"end"}\n\n')));
        c.close();
      },
    }) as unknown as ReadableStream<Uint8Array>;
    Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
    const out: unknown[] = [];
    for await (const e of parseSse(body)) {
      out.push(e);
    }
    expect(out).toEqual([
      { type: "source", source: backend.sources[0] },
      { type: "source", source: backend.sources[1] },
      { type: "end" },
    ]);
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

  it("passo das ferramentas novas do backend é aceito; ferramenta desconhecida não quebra o stream", async () => {
    const events = [
      { type: "tool", name: "ofertas_dos_monitores", status: "started" },
      { type: "tool", name: "ferramenta_do_futuro", status: "started" },
      { type: "text", delta: "Oi" },
    ];
    const body = new NodeReadableStream<Uint8Array>({
      start(c) {
        for (const e of events) {
          c.enqueue(new Uint8Array(Buffer.from(`data: ${JSON.stringify(e)}\n\n`)));
        }
        c.close();
      },
    }) as unknown as ReadableStream<Uint8Array>;
    const out: unknown[] = [];
    Object.assign(globalThis, { TextDecoder: NodeTextDecoder });
    for await (const e of parseSse(body)) {
      out.push(e);
    }
    expect(out).toEqual([events[0], events[2]]);
  });
});

describe("extensões do contrato (#879)", () => {
  it("passo traz duração e erro; fonte traz preço, loja e só imagem https", () => {
    const ev = { type: "tool", name: "gerar_anuncio", status: "error", durationMs: 800 };
    expect(chatStreamEventSchema.safeParse(ev).success).toBe(true);
    const base = { kind: "product", id: "p1", label: "Fone", price: "R$ 1", store: "Loja" };
    expect(chatSourceSchema.safeParse({ ...base, imageUrl: "https://x.test/a.png" }).success).toBe(
      true
    );
    expect(chatSourceSchema.safeParse({ ...base, imageUrl: "javascript:alert(1)" }).success).toBe(
      false
    );
    expect(chatSourceSchema.safeParse({ ...base, imageUrl: "http://x.test/a.png" }).success).toBe(
      false
    );
  });

  it("reducer guarda duração e erro do passo", () => {
    const sent = chatReducer(initialChatState, { type: "send", id: "u-1", text: "oi" });
    const s = run(
      sent,
      { type: "tool", name: "pesquisar_produto", status: "started" },
      { type: "tool", name: "pesquisar_produto", status: "error", durationMs: 900 }
    );
    expect(s.turns.at(-1)?.steps).toEqual([
      { name: "pesquisar_produto", status: "error", durationMs: 900 },
    ]);
  });

  it("funil usa as 6 etapas do backend e aceita etapa sem fonte (null)", () => {
    const stages = FUNNEL_STAGES.map((stage) => ({
      stage,
      count: stage === "arte_criada" ? null : 1,
    }));
    expect(chatFunnelSchema.safeParse({ stages, next: null }).success).toBe(true);
    expect(
      chatFunnelSchema.safeParse({ stages: [{ stage: "x", count: 1 }], next: null }).success
    ).toBe(false);
  });

  it("feedback com motivo é de lista fixa e o contrato nunca tem userId (BR-CHAT-003)", () => {
    expect(chatFeedbackSchema.safeParse({ value: "down", reason: "wrong" }).success).toBe(true);
    expect(chatFeedbackSchema.safeParse({ value: "down", reason: "inventado" }).success).toBe(
      false
    );
    expect(JSON.stringify(Object.keys(chatMessageSchema.shape))).not.toContain("userId");
  });

  it("trocar de sessão (reset) limpa conversa, funil e erro, sem vazar para o próximo usuário", () => {
    const s = run(chatReducer(initialChatState, { type: "send", id: "u-1", text: "segredo" }), {
      type: "text",
      delta: "resposta",
    });
    const withFunnel = chatReducer(s, {
      type: "funnel",
      funnel: { stages: [], next: null },
    });
    const cleared = chatReducer(withFunnel, { type: "reset" });
    expect(cleared.turns).toEqual([]);
    expect(cleared.lastUserText).toBeNull();
    expect(cleared.errorCode).toBeNull();
  });
});
