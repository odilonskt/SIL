// Verificação pública de saúde: o Worker responde (front) e a API responde pelo mesmo caminho que o navegador usa.
// Serve para monitor externo e para a conferência manual depois de um deploy. Não devolve URL, versão nem detalhe interno.
export const dynamic = "force-dynamic";

const API_TIMEOUT_MS = 5000;

async function apiIsUp(origin: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/api/v1/status`, {
      cache: "no-store",
      // O WAF do backend recusa (403) requisições sem User-Agent.
      headers: { "User-Agent": "sil-healthz" },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function apiState(origin: string | undefined): Promise<"ok" | "down" | "unconfigured"> {
  if (!origin) {
    return "unconfigured";
  }
  return (await apiIsUp(origin)) ? "ok" : "down";
}

export async function GET(): Promise<Response> {
  // Embutida no build a partir de API_ORIGIN (next.config.ts). Vazia em dev/Docker, onde não há proxy.
  const api = await apiState(process.env.SIL_API_ORIGIN);
  const healthy = api !== "down";
  return Response.json(
    { status: healthy ? "ok" : "degraded", front: "ok", api },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
