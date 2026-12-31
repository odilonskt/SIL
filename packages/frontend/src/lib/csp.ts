interface CspOptions {
  isDev: boolean;
  /** URL da API (com ou sem caminho); só a origem entra na política. */
  apiOrigin: string;
  /** Microsoft Clarity configurado: libera os domínios dele (lista oficial de CSP do Clarity). */
  clarity?: boolean;
  /** ID do Google Ads configurado (o pixel do Meta é uma imagem, já coberta por `img-src https:`). */
  googleAds?: boolean;
  /** Google Analytics 4 configurado: libera os domínios do guia oficial de CSP dele. */
  googleAnalytics?: boolean;
}

const CLARITY_SOURCES = "https://*.clarity.ms https://c.bing.com";
// Lista do guia oficial de CSP do Google para o gtag com Google Ads.
const ADS_SCRIPT_SOURCES =
  "https://www.googletagmanager.com https://www.googleadservices.com https://www.google.com";
const ADS_CONNECT_SOURCES = `${ADS_SCRIPT_SOURCES} https://www.google.com.br https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://ad.doubleclick.net`;

const GA_SOURCES =
  "https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com";

export function buildCsp(nonce: string, options: CspOptions): string {
  const { isDev, apiOrigin, clarity = false, googleAds = false, googleAnalytics = false } = options;
  let api = "";
  try {
    api = new URL(apiOrigin).origin;
  } catch {
    // sem origem válida da API, só 'self'
  }
  const withApi = (base: string) => (api ? `${base} ${api}` : base);
  const withClarity = (base: string) => (clarity ? `${base} ${CLARITY_SOURCES}` : base);
  const withAds = (base: string, sources: string) => (googleAds ? `${base} ${sources}` : base);

  const withGa = (base: string) => (googleAnalytics ? `${base} ${GA_SOURCES}` : base);

  return [
    "default-src 'self'",
    // 'strict-dynamic' já deixa o script do Clarity inserido pelo nosso código; o host fica para navegadores antigos.
    withGa(
      withAds(
        withClarity(
          `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`
        ),
        ADS_SCRIPT_SOURCES
      )
    ),
    // shortcut: 'unsafe-inline' em estilo (motion/recharts/style=), ver design D3
    "style-src 'self' 'unsafe-inline'",
    withApi("img-src 'self' data: blob: https:"),
    "font-src 'self'",
    withGa(withAds(withClarity(withApi("connect-src 'self'")), ADS_CONNECT_SOURCES)),
    ...(googleAds ? ["frame-src 'self' https://www.googletagmanager.com"] : []),
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
