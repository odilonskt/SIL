import type { MetadataRoute } from "next";

import { absoluteUrl, getSiteUrl, NOINDEX_PREFIXES } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", ...NOINDEX_PREFIXES] }],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: getSiteUrl(),
  };
}
