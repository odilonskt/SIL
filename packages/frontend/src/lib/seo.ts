/**
 * Fonte única do SEO: URL do site, páginas públicas e áreas que os buscadores não devem indexar.
 * robots.ts, sitemap.ts, next.config.ts (X-Robots-Tag) e o layout raiz leem daqui, para as listas não divergirem.
 */

export const SITE_NAME = "SIL";

/** Em produção, defina NEXT_PUBLIC_APP_URL no build (Workers Builds); o valor entra no bundle em tempo de build. */
const FALLBACK_SITE_URL = "http://localhost:3000";

/** Locale do Open Graph (formato ll_RR) para cada idioma do site. */
export const OG_LOCALES: Record<string, string> = {
  pt: "pt_BR",
  en: "en_US",
  es: "es_ES",
  zh: "zh_CN",
  ja: "ja_JP",
  ko: "ko_KR",
  ar: "ar_AR",
};

export function getSiteUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim();
  // Variável vazia também cai no padrão.
  let url = configured === "" ? FALLBACK_SITE_URL : configured;
  while (url.endsWith("/")) {
    url = url.slice(0, -1);
  }
  return url;
}

export function absoluteUrl(path = "/"): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${getSiteUrl()}${suffix}`;
}

/** Páginas públicas fixas que entram no sitemap (blog e docs são acrescentados a partir do conteúdo). */
export const PUBLIC_STATIC_PATHS = [
  "/",
  "/precos",
  "/blog",
  "/docs",
  "/help",
  "/status",
  "/privacy",
  "/terms",
] as const;

/** Rotas atrás de login (DashboardShell) ou transacionais: nunca devem aparecer numa busca. */
export const NOINDEX_PREFIXES = [
  "/admin",
  "/affiliate-links",
  "/affiliations",
  "/analytics",
  "/automations",
  "/bots",
  "/compose",
  "/coupons",
  "/dashboard",
  "/feedback",
  "/forgot-password",
  "/generations",
  "/login",
  "/monitor",
  "/notifications",
  "/products",
  "/profile",
  "/redeem",
  "/referral",
  "/register",
  "/reports",
  "/reset-password",
  "/settings",
  "/staff",
  "/status/confirm",
  "/status/unsubscribe",
  "/story-backgrounds",
  "/support",
  "/users",
] as const;
