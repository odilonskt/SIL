import { NextResponse, type NextRequest } from "next/server";

import { localeCookieName } from "./i18n/config";
import { localeFromCountry } from "./i18n/country-locale";
import { getClarityProjectId } from "./lib/clarity";
import { buildCsp } from "./lib/csp";
import { getGoogleTagId } from "./lib/ga";
import { getAdsConfig } from "./lib/pixels";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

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
    clarity: !!getClarityProjectId(),
    googleAds: !!getAdsConfig().googleAdsId,
    googleAnalytics: !!getGoogleTagId(),
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // O Next lê o nonce do header de CSP da requisição para marcar seus scripts.
  requestHeaders.set("content-security-policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // Report-Only até o smoke test (design D6); não impor sem o aval humano.
  response.headers.set("Content-Security-Policy-Report-Only", csp);

  // Só decide pelo IP na primeira visita — depois que existe um cookie
  // (escolhido pelo usuário ou já palpitado aqui antes), ele manda, e o
  // fallback por Accept-Language em src/i18n/request.ts continua valendo
  // sempre que o país não mapear pra nenhum idioma suportado.
  if (request.cookies.get(localeCookieName)) {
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
    response.cookies.set(localeCookieName, locale, {
      path: "/",
      maxAge: ONE_YEAR_IN_SECONDS,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }

  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)"],
};
