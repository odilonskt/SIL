import { defaultLocale, isLocale, type Locale } from "./config";

/**
 * Páginas públicas com conteúdo realmente traduzido: só elas têm URL por idioma (`/en`, `/en/precos`...) e hreflang.
 * Blog, docs, help, privacy e terms estão só em pt; prefixá-las criaria conteúdo duplicado.
 */
export const LOCALIZED_PATHS = ["/", "/precos"] as const;

/** Nome do header que o proxy usa para dizer ao Next qual idioma a URL pede (sempre sobrescrito, nunca do cliente). */
export const LOCALE_HEADER = "x-locale";

export function isLocalizedPath(path: string): boolean {
  return (LOCALIZED_PATHS as readonly string[]).includes(path);
}

/** Separa "/en/precos" em { locale: "en", rest: "/precos" }; sem prefixo de idioma, locale é null. */
export function parseLocalePrefix(pathname: string): { locale: Locale | null; rest: string } {
  const [, first = "", ...others] = pathname.split("/");
  if (!isLocale(first)) {
    return { locale: null, rest: pathname };
  }
  const rest = `/${others.join("/")}`.replace(/\/+$/, "");
  return { locale: first, rest: rest || "/" };
}

/**
 * Caminho no idioma pedido: pt (padrão) fica sem prefixo. Só prefixa as páginas localizadas; qualquer outra rota
 * (docs, login...) volta intacta. Aceita âncora e query ("/#faq" -> "/en#faq").
 */
export function localePath(href: string, locale: Locale): string {
  const cut = href.search(/[#?]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  const suffix = cut === -1 ? "" : href.slice(cut);
  if (locale === defaultLocale || !isLocalizedPath(path)) {
    return href;
  }
  return `${path === "/" ? `/${locale}` : `/${locale}${path}`}${suffix}`;
}

/** Idioma preferido: cookie válido, depois Accept-Language (primeira tag), senão o padrão. */
export function preferredLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (cookie && isLocale(cookie)) {
    return cookie;
  }
  const preferred = acceptLanguage?.split(",")[0]?.split("-")[0]?.trim().toLowerCase();
  return preferred && isLocale(preferred) ? preferred : defaultLocale;
}
