import type { MetadataRoute } from "next";

import { locales } from "@/i18n/config";
import { isLocalizedPath, localePath } from "@/i18n/paths";
import { absoluteUrl, localizedAlternates, PUBLIC_STATIC_PATHS } from "@/lib/seo";
import { docsSource, getBlogPosts } from "@/lib/source";

export default function sitemap(): MetadataRoute.Sitemap {
  // Páginas traduzidas: uma entrada por idioma, cada uma listando todas as versões (hreflang recíproco).
  const staticEntries: MetadataRoute.Sitemap = PUBLIC_STATIC_PATHS.flatMap((path) => {
    const base = {
      changeFrequency: path === "/" ? ("weekly" as const) : ("monthly" as const),
      priority: path === "/" ? 1 : 0.7,
    };
    if (!isLocalizedPath(path)) {
      return [{ url: absoluteUrl(path), ...base }];
    }
    const { languages } = localizedAlternates(path, "pt");
    return locales.map((locale) => ({
      url: absoluteUrl(localePath(path, locale)),
      alternates: { languages },
      ...base,
    }));
  });

  const blogEntries: MetadataRoute.Sitemap = getBlogPosts().map((post) => ({
    url: absoluteUrl(post.url),
    lastModified: new Date(post.data.date),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  // /docs já está em PUBLIC_STATIC_PATHS (a página índice); aqui entram as demais.
  const docsEntries: MetadataRoute.Sitemap = docsSource
    .getPages()
    .filter((page) => page.url !== "/docs")
    .map((page) => ({
      url: absoluteUrl(page.url),
      changeFrequency: "monthly",
      priority: 0.5,
    }));

  return [...staticEntries, ...blogEntries, ...docsEntries];
}
