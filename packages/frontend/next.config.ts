import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { NOINDEX_PREFIXES } from "./src/lib/seo";

/** @type {import('next').NextConfig} */
const securityHeaders = [
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // HTTPS obrigatório no navegador por 1 ano (RFC 6797). O backend já manda o mesmo pelo helmet/nginx; o front no
  // Cloudflare não mandava. Em http (dev local) o navegador ignora este cabeçalho. Sem "preload": isso é decisão do dono.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  // geoip-country lê seus dados via fs; empacotado pelo Turbopack o caminho quebra.
  serverExternalPackages: ["geoip-country"],

  // Origem da API embutida no build, só para /healthz (src/app/healthz/route.ts). Não é segredo: é o host público da API.
  env: { SIL_API_ORIGIN: process.env.API_ORIGIN?.replace(/\/$/, "") ?? "" },

  // Na Cloudflare o navegador só fala com o Worker (mesma origem): o cookie de login é sameSite=strict e a API fica em
  // outro site. API_ORIGIN (ex.: https://api.sil.odilon.luciano.sh) é lida no build; sem ela (dev, Docker) não há proxy.
  rewrites: () => {
    const apiOrigin = process.env.API_ORIGIN?.replace(/\/$/, "");
    if (!apiOrigin) {
      return Promise.resolve([]);
    }
    return Promise.resolve({
      beforeFiles: [
        { source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` },
        { source: "/uploads/:path*", destination: `${apiOrigin}/uploads/:path*` },
      ],
    });
  },

  headers: () =>
    Promise.resolve([
      { source: "/:path*", headers: securityHeaders },
      // Áreas logadas e transacionais: o buscador não indexa nem segue links (robots.ts só impede o rastreio).
      ...NOINDEX_PREFIXES.map((prefix) => ({
        source: `${prefix}/:path*`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ]),

  transpilePackages: ["@shared"],

  reactStrictMode: true,

  images: {
    // AVIF (cerca de 20% menor que o WebP) quando o navegador aceita; WebP como reserva. O `Accept` precisa chegar
    // ao Next: o nginx repassa os cabeçalhos por padrão. Sem `remotePatterns` de propósito: imagens de produto vêm
    // de hosts arbitrários dos marketplaces e seguem em <img> com lazy loading (ver product-card.tsx).
    formats: ["image/avif", "image/webp"],
  },

  typescript: {
    ignoreBuildErrors: false,
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const withMDX = createMDX();

export default withMDX(withNextIntl(nextConfig));
