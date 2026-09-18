import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBlogPosts } from "@/lib/source";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Blog | FeedBack Pro",
  description: "Dicas e novidades sobre automação de marketing de afiliados",
};

export default function BlogPage() {
  const posts = getBlogPosts();

  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/">Início</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Blog</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">
        Blog
      </h1>
      <p className="mt-2 text-muted-foreground">
        Dicas e novidades sobre automação de marketing de afiliados.
      </p>

      <ul className="mt-10 space-y-4">
        {posts.map((post) => (
          <li key={post.url}>
            <Link href={post.url} className="block">
              <Card className="transition-colors hover:border-primary/40">
                <CardHeader>
                  <CardTitle className="text-lg">{post.data.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    {post.data.description}
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    <time dateTime={post.data.date}>
                      {new Date(post.data.date).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "long",
                        year: "numeric",
                      })}
                    </time>
                  </p>
                </CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
