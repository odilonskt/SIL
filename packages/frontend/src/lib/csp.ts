interface CspOptions {
  isDev: boolean;
  /** URL da API (com ou sem caminho); só a origem entra na política. */
  apiOrigin: string;
}

export function buildCsp(nonce: string, { isDev, apiOrigin }: CspOptions): string {
  let api = "";
  try {
    api = new URL(apiOrigin).origin;
  } catch {
    // sem origem válida da API, só 'self'
  }
  const withApi = (base: string) => (api ? `${base} ${api}` : base);

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // shortcut: 'unsafe-inline' em estilo (motion/recharts/style=), ver design D3
    "style-src 'self' 'unsafe-inline'",
    withApi("img-src 'self' data: blob: https:"),
    "font-src 'self'",
    withApi("connect-src 'self'"),
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
