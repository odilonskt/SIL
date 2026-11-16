// Imports relativos: o next.config.ts importa este arquivo antes do alias "@/" existir.
import { locales, type Locale } from "../i18n/config";
import { localePath } from "../i18n/paths";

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
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() || FALLBACK_SITE_URL;
  return raw.replace(/\/+$/, "");
}

export function absoluteUrl(path = "/"): string {
  return `${getSiteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Páginas públicas fixas que entram no sitemap (blog e docs são acrescentados a partir do conteúdo). */
export const PUBLIC_STATIC_PATHS = ["/", "/precos", "/blog", "/docs", "/help", "/status", "/privacy", "/terms"] as const;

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
  "/users",
] as const;

/** canonical do idioma atual + hreflang de todos os idiomas (e x-default = pt) de uma página localizada. */
export function localizedAlternates(path: string, locale: Locale) {
  const languages: Record<string, string> = Object.fromEntries(
    locales.map((code) => [code, absoluteUrl(localePath(path, code))]),
  );
  languages["x-default"] = absoluteUrl(path);
  return { canonical: absoluteUrl(localePath(path, locale)), languages };
}
