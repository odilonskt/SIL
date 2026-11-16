import type { MetadataRoute } from "next";

import { absoluteUrl, AI_ASSISTANT_BOTS, getSiteUrl, NOINDEX_PREFIXES } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // Um grupo próprio substitui o "*" para aquele robô, então as áreas privadas se repetem aqui.
  const disallow = ["/api/", ...NOINDEX_PREFIXES];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: [...AI_ASSISTANT_BOTS], allow: "/", disallow },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: getSiteUrl(),
  };
}
