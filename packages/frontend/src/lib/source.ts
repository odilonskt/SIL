import { loader } from "fumadocs-core/source";
import { defineCollections, defineDocs } from "fumadocs-mdx/macro";
import { z } from "zod";

export const docs = defineDocs({
  dir: "content/docs",
});

export const blogCollection = defineCollections({
  type: "doc",
  dir: "content/blog",
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.string(),
    author: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    published: z.boolean().default(true),
  }),
});

export const docsSource = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
});

export const blogSource = loader({
  baseUrl: "/blog",
  source: blogCollection.toFumadocsSource(),
});

export function getBlogPosts() {
  return blogSource
    .getPages()
    .filter((page) => page.data.published)
    .sort((a, b) => +new Date(b.data.date) - +new Date(a.data.date));
}
