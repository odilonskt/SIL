import type { ChatClientEvent } from "./client";
import type { ChatAccess, ChatQuota } from "./contract";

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
  yield { type: "tool", name: "pesquisar_produto", status: "done" };
  for (const word of "Exemplo: encontrei uma opção. Veja a fonte abaixo e diga se quer que eu prepare um anúncio.".split(
    " "
  )) {
    await sleep(60, signal);
    yield { type: "text", delta: `${word} ` };
  }
  yield {
    type: "source",
    source: { kind: "product", id: PRODUCT_ID, label: "Fone Bluetooth X (exemplo)" },
  };
  yield {
    type: "proposed_action",
    actionId: "0b8f4d2e-7a31-4e6c-8d15-9c3a1f7e2b44",
    tool: "gerar_anuncio",
    params: { productId: PRODUCT_ID },
  };
  yield { type: "end" };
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
