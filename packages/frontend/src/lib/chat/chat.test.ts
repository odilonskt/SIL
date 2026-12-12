import { readFileSync } from "fs";
import { join } from "path";
import { ReadableStream as NodeReadableStream } from "stream/web";
import { TextDecoder as NodeTextDecoder } from "util";

import { parseSse } from "./client";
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
