import geoip from "geoip-country";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { localeFromCountry } from "./i18n/country-locale";
import { localeCookieName } from "./i18n/config";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

function getClientIp(request: NextRequest): string | null {
  // X-Real-IP é sobrescrito pelo nosso próprio Nginx com $remote_addr (ver
  // nginx.conf), então não pode ser forjado pelo cliente. X-Forwarded-For já
  // é mais arriscado: um cliente pode mandar o header com valores próprios,
  // e o Nginx só *anexa* o IP real no final da lista — por isso pegamos o
  // último item (o que o nosso proxy escreveu), nunca o primeiro.
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp;
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const lastForwarded = forwardedFor?.split(",").pop()?.trim();
  return lastForwarded || null;
}

export function proxy(request: NextRequest) {
  const response = NextResponse.next();

  // Só decide pelo IP na primeira visita — depois que existe um cookie
  // (escolhido pelo usuário ou já palpitado aqui antes), ele manda, e o
  // fallback por Accept-Language em src/i18n/request.ts continua valendo
  // sempre que o país não mapear pra nenhum idioma suportado.
  if (request.cookies.get(localeCookieName)) {
    return response;
  }

  const ip = getClientIp(request);
  const country = ip ? geoip.lookup(ip)?.country : null;
  const locale = country ? localeFromCountry(country) : undefined;

  if (locale) {
    response.cookies.set(localeCookieName, locale, {
      path: "/",
      maxAge: ONE_YEAR_IN_SECONDS,
      sameSite: "lax",
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
