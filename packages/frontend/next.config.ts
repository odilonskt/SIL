import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/** @type {import('next').NextConfig} */
const securityHeaders = [
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  // geoip-country lê seus dados via fs; empacotado pelo Turbopack o caminho quebra.
  serverExternalPackages: ["geoip-country"],

  headers: () => Promise.resolve([{ source: "/:path*", headers: securityHeaders }]),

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
