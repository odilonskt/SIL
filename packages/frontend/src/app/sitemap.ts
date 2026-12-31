import type { MetadataRoute } from "next";

import { absoluteUrl, PUBLIC_STATIC_PATHS } from "@/lib/seo";
import { docsSource, getBlogPosts } from "@/lib/source";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries: MetadataRoute.Sitemap = PUBLIC_STATIC_PATHS.map((path) => ({
    url: absoluteUrl(path),
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.7,
  }));

  const blogEntries: MetadataRoute.Sitemap = getBlogPosts().map((post) => ({
    url: absoluteUrl(post.url),
    lastModified: new Date(post.data.updated ?? post.data.date),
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
