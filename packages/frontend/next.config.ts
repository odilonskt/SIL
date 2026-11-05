import { createMDX } from "fumadocs-mdx/next";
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

const nextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  // geoip-country lê seus dados via fs; empacotado pelo Turbopack o caminho quebra.
  serverExternalPackages: ["geoip-country"],

  headers: () => Promise.resolve([{ source: "/:path*", headers: securityHeaders }]),

  transpilePackages: ["@shared"],

  reactStrictMode: true,

  typescript: {
    ignoreBuildErrors: false,
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const withMDX = createMDX();

export default withMDX(withNextIntl(nextConfig));
