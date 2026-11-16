import { NextResponse, type NextRequest } from "next/server";

import { defaultLocale, localeCookieName, type Locale } from "./i18n/config";
import { localeFromCountry } from "./i18n/country-locale";
import {
  isLocalizedPath,
  LOCALE_HEADER,
  localePath,
  parseLocalePrefix,
  preferredLocale,
} from "./i18n/paths";
import { buildCsp } from "./lib/csp";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

// Robôs de busca/preview nunca são redirecionados por idioma: veem sempre a versão pt da URL sem prefixo.
const BOT_PATTERN = /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|bingpreview/i;

function setLocaleCookie(response: NextResponse, locale: Locale) {
  response.cookies.set(localeCookieName, locale, {
    path: "/",
    maxAge: ONE_YEAR_IN_SECONDS,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

function getClientIp(request: NextRequest): string | null {
  // Sem nginx na frente (dev), x-real-ip/x-forwarded-for vêm do cliente e são
  // forjáveis: só confiamos neles quando a implantação declara TRUST_PROXY_HEADERS.
  if (process.env.TRUST_PROXY_HEADERS !== "true") {
    return null;
  }

  // X-Real-IP é sobrescrito pelo nosso Nginx com $remote_addr (ver nginx.conf).
  // X-Forwarded-For: o Nginx só *anexa* o IP real no final, então vale o último item.
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp;
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  return forwardedFor?.split(",").pop()?.trim() ?? null;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, {
    isDev: process.env.NODE_ENV === "development",
    apiOrigin: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
  });
  const requestHeaders = new Headers(request.headers);
  // Nunca confiar no que o cliente manda: só este proxy decide o idioma da URL.
  requestHeaders.delete(LOCALE_HEADER);
  requestHeaders.set("x-nonce", nonce);
  // O Next lê o nonce do header de CSP da requisição para marcar seus scripts.
  requestHeaders.set("content-security-policy", csp);

  const { pathname } = request.nextUrl;
  const { locale: prefixed, rest } = parseLocalePrefix(pathname);
  const currentCookie = request.cookies.get(localeCookieName)?.value;

  if (prefixed) {
    const target = request.nextUrl.clone();
    target.pathname = rest;
    // /pt/... (pt é o padrão, sem prefixo) e prefixo em rota sem tradução: uma URL só, sem conteúdo duplicado.
    if (prefixed === defaultLocale || !isLocalizedPath(rest)) {
      const redirect = NextResponse.redirect(target, 308);
      setLocaleCookie(redirect, prefixed);
      return redirect;
    }
    requestHeaders.set(LOCALE_HEADER, prefixed);
    const rewritten = NextResponse.rewrite(target, { request: { headers: requestHeaders } });
    rewritten.headers.set("Content-Security-Policy-Report-Only", csp);
    // Quem chegou por /en/... (busca, link) segue em inglês na área logada também.
    if (currentCookie !== prefixed) {
      setLocaleCookie(rewritten, prefixed);
    }
    return rewritten;
  }

  if (isLocalizedPath(pathname)) {
    const wanted = BOT_PATTERN.test(request.headers.get("user-agent") ?? "")
      ? defaultLocale
      : preferredLocale(currentCookie, request.headers.get("accept-language"));
    if (wanted !== defaultLocale) {
      const target = request.nextUrl.clone();
      target.pathname = localePath(pathname, wanted);
      return NextResponse.redirect(target, 307);
    }
    // A URL sem prefixo é sempre pt, mesmo que o cookie diga outra coisa (bots, por exemplo).
    requestHeaders.set(LOCALE_HEADER, defaultLocale);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // Report-Only até o smoke test (design D6); não impor sem o aval humano.
  response.headers.set("Content-Security-Policy-Report-Only", csp);

  // Só decide pelo IP na primeira visita — depois que existe um cookie
  // (escolhido pelo usuário ou já palpitado aqui antes), ele manda, e o
  // fallback por Accept-Language em src/i18n/request.ts continua valendo
  // sempre que o país não mapear pra nenhum idioma suportado.
  if (currentCookie) {
    return response;
  }

  const ip = getClientIp(request);
  let country: string | null | undefined = null;
  if (ip) {
    try {
      // Import dinâmico: os dados do geoip só carregam quando há IP confiável e uma falha não derruba a página.
      const { default: geoip } = await import("geoip-country");
      country = geoip.lookup(ip)?.country;
    } catch {
      country = null; // cai no Accept-Language
    }
  }
  const locale = country ? localeFromCountry(country) : undefined;

  if (locale) {
    setLocaleCookie(response, locale);
  }

  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|llms.txt).*)"],
};
