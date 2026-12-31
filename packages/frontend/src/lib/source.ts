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
    /** Data da última revisão do texto; aparece na página e vira `dateModified`. */
    updated: z.string().optional(),
    author: z.string().optional(),
    /** Perguntas mostradas no fim do post; o mesmo texto vira `FAQPage`. */
    faq: z.array(z.object({ pergunta: z.string(), resposta: z.string() })).optional(),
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
