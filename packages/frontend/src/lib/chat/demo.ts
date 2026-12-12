import type { ChatClientEvent } from "./client";
import type { ChatAccess, ChatFunnel, ChatPromo, ChatQuota, PromoResult } from "./contract";

/**
 * Servidor de mentira para testar a janela sem backend (NEXT_PUBLIC_CHAT_MODE=demo).
 * Segue a fixture do contrato (conversation.fixture.json). Textos de exemplo, sem promessa de venda.
 * Truques: "erro" (falha), "cota" (esgota), "poucas" (restam 2), "espera" (429 com contagem), "lento".
 */
const DEMO_LIMIT = 10;
let used = 0;
let failOnce = true;
let flows = 0;

const PRODUCT_ID = "6f1c1a52-3b7e-4c1d-9a8e-2d5b7c9e0a11";
const nextMidnight = (): string => {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.toISOString();
};
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("aborted", "AbortError"));
    });
  });

export async function* demoStream(
  text: string,
  signal: AbortSignal
): AsyncGenerator<ChatClientEvent> {
  const q = text.toLowerCase();
  if (q.includes("poucas")) {
    used = DEMO_LIMIT - 2; // cenário: poucas mensagens restantes (resposta curta, não conta como fluxo)
    yield { type: "text", delta: "Exemplo: faltam poucas mensagens hoje." };
    yield { type: "end" };
    return;
  }
  if (q.includes("espera")) {
    yield { type: "retry_after", seconds: 20 }; // cenário: 429 com contagem regressiva
    return;
  }
  if (q.includes("funil")) {
    yield { type: "funnel", funnel: DEMO_FUNNEL };
    yield { type: "end" };
    return;
  }
  if (q.includes("divulg")) {
    yield {
      type: "text",
      delta: "Exemplo: preparei um texto. Edite, escolha os destinos e confirme.",
    };
    yield { type: "promo", promo: DEMO_PROMO };
    yield { type: "end" };
    return;
  }
  await sleep(q.includes("lento") ? 2500 : 600, signal);
  if (used >= DEMO_LIMIT || q.includes("cota")) {
    used = DEMO_LIMIT;
    yield { type: "error", code: "QUOTA_EXCEEDED", message: "Cota esgotada" };
    return;
  }
  if (q.includes("erro") && failOnce) {
    failOnce = false; // o "tentar de novo" funciona
    yield { type: "error", code: "demo_failure", message: "Falha de exemplo" };
    return;
  }
  used += 1;
  flows += 1;
  yield { type: "tool", name: "pesquisar_produto", status: "started" };
  await sleep(700, signal);
  yield { type: "tool", name: "pesquisar_produto", status: "done", durationMs: 700 };
  for (const word of "Exemplo: encontrei uma opção. Veja a fonte abaixo e diga se quer que eu prepare um anúncio.".split(
    " "
  )) {
    await sleep(60, signal);
    yield { type: "text", delta: `${word} ` };
  }
  yield {
    type: "source",
    source: {
      kind: "product",
      id: PRODUCT_ID,
      label: "Fone Bluetooth X (exemplo)",
      price: "R$ 129,90",
      store: "Loja de exemplo",
    },
  };
  yield {
    type: "proposed_action",
    actionId: "0b8f4d2e-7a31-4e6c-8d15-9c3a1f7e2b44",
    tool: "gerar_anuncio",
    params: { productId: PRODUCT_ID },
  };
  yield { type: "end" };
}

/** Funil de exemplo (rotulado como Exemplo na tela); em produção vem só de dado real. */
const DEMO_FUNNEL: ChatFunnel = {
  stages: [
    { stage: "pesquisado", count: 4 },
    { stage: "anuncio_criado", count: 2 },
    { stage: "arte_criada", count: null },
    { stage: "agendado", count: 1 },
    { stage: "publicado", count: 1 },
    { stage: "com_cliques", count: 0 },
  ],
  next: { tool: "gerar_anuncio", label: "Criar anúncio do próximo produto" },
};
const DEMO_PROMO: ChatPromo = {
  id: "3c9d7e10-5a42-4b8f-a1c6-7e2f9b0d4a55",
  text: "Exemplo: Fone Bluetooth X com desconto hoje. Confira o link.",
  destinations: [
    {
      id: "tg",
      name: "Telegram (canal de exemplo)",
      preview: "Fone Bluetooth X com desconto hoje.",
    },
    {
      id: "wa",
      name: "WhatsApp (grupo de exemplo)",
      preview: "Fone Bluetooth X com desconto hoje.",
    },
  ],
};

/** Demo: o primeiro destino envia e o segundo falha, para mostrar o resultado parcial. */
export async function demoPublish(
  _promoId: string,
  ids: string[],
  mode: "now" | "schedule"
): Promise<PromoResult[]> {
  await new Promise((r) => setTimeout(r, 400));
  const ok = mode === "now" ? "sent" : "scheduled";
  return ids.map((destinationId, i) => ({ destinationId, status: i === 1 ? "failed" : ok }));
}

export const demoQuota = (): Promise<ChatQuota> =>
  Promise.resolve({ limit: DEMO_LIMIT, used, resetsAt: nextMidnight() });

export async function demoConfirm(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
}

/** Demo: depois de 1 fluxo completo (pesquisa + rascunho) o teste único acaba. Recarregue a página para repetir. */
export const demoAccess = (): Promise<ChatAccess> =>
  Promise.resolve({
    trial: { used: flows >= 1 },
    upgrade: { planName: null, href: "/settings" },
  });

export const demoState = async (): Promise<{ quota: ChatQuota; access: ChatAccess }> => ({
  quota: await demoQuota(),
  access: await demoAccess(),
});
