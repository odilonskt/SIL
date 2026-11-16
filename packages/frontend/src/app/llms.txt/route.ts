import { buildLlmsTxt } from "@/lib/llms";
import { docsSource, getBlogPosts } from "@/lib/source";

export function GET(): Response {
  const body = buildLlmsTxt({
    docs: docsSource.getPages().map((page) => ({
      title: page.data.title,
      url: page.url,
      description: page.data.description,
    })),
    posts: getBlogPosts().map((post) => ({
      title: post.data.title,
      url: post.url,
      description: post.data.description,
    })),
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
