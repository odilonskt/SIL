const PROXIED_PREFIXES = ["/api/v1/", "/uploads/"];

/**
 * Roda na entrada do Worker, antes do OpenNext. Remove todo `x-sil-*` vindo do navegador (ninguém forja o IP) e,
 * nas rotas repassadas ao backend, manda o segredo compartilhado e o IP real (`cf-connecting-ip`, que a Cloudflare
 * sempre sobrescreve). O backend só confia no IP quando o segredo bate (FRONTEND_PROXY_SECRET).
 */
export function withSilProxyHeaders(request: Request, secret: string | undefined): Request {
  const headers = new Headers(request.headers);
  for (const name of Array.from(headers.keys())) {
    if (name.startsWith("x-sil-")) {
      headers.delete(name);
    }
  }

  const clientIp = request.headers.get("cf-connecting-ip");
  const { pathname } = new URL(request.url);
  if (secret && clientIp && PROXIED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    headers.set("x-sil-proxy-secret", secret);
    headers.set("x-sil-client-ip", clientIp);
  }

  return new Request(request, { headers });
}
