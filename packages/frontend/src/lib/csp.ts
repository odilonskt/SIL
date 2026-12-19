interface CspOptions {
  isDev: boolean;
  /** URL da API (com ou sem caminho); só a origem entra na política. */
  apiOrigin: string;
  /** Microsoft Clarity configurado: libera os domínios dele (lista oficial de CSP do Clarity). */
  clarity?: boolean;
}

const CLARITY_SOURCES = "https://*.clarity.ms https://c.bing.com";

export function buildCsp(nonce: string, { isDev, apiOrigin, clarity = false }: CspOptions): string {
  let api = "";
  try {
    api = new URL(apiOrigin).origin;
  } catch {
    // sem origem válida da API, só 'self'
  }
  const withApi = (base: string) => (api ? `${base} ${api}` : base);
  const withClarity = (base: string) => (clarity ? `${base} ${CLARITY_SOURCES}` : base);

  return [
    "default-src 'self'",
    // 'strict-dynamic' já deixa o script do Clarity inserido pelo nosso código; o host fica para navegadores antigos.
    withClarity(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`
    ),
    // shortcut: 'unsafe-inline' em estilo (motion/recharts/style=), ver design D3
    "style-src 'self' 'unsafe-inline'",
    withApi("img-src 'self' data: blob: https:"),
    "font-src 'self'",
    withClarity(withApi("connect-src 'self'")),
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
