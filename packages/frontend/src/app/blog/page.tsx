import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBlogPosts } from "@/lib/source";
import { ArrowRight, ImageOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Blog | FeedBack Pro",
  description: "Dicas e novidades sobre automação de marketing de afiliados",
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export default function BlogPage() {
  const [featured, ...rest] = getBlogPosts();

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <span className="text-sm font-bold tracking-wide text-primary">BLOG</span>
          <h1 className="mt-2 text-balance text-4xl font-semibold tracking-tight text-foreground">
            Dicas e novidades sobre automação de afiliados
          </h1>
          <p className="mt-3 text-lg text-muted-foreground">
            Guias práticos e novidades de produto — sempre com integrações
            oficiais dos marketplaces e canais.
          </p>
        </div>

        {!featured ? (
          <p className="mt-12 text-sm text-muted-foreground">
            Nenhum post publicado ainda.
          </p>
        ) : (
          <>
            <Link href={featured.url} className="mt-10 block">
              <Card className="overflow-hidden transition-colors hover:border-primary/40">
                <div className="flex flex-col gap-6 p-6 md:flex-row md:items-center">
                  <div className="flex h-48 w-full shrink-0 items-center justify-center rounded-xl border border-border bg-muted md:w-80">
                    <ImageOff className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-3">
                    <time
                      dateTime={featured.data.date}
                      className="text-xs font-semibold text-muted-foreground"
                    >
                      {formatDate(featured.data.date)}
                    </time>
                    <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                      {featured.data.title}
                    </h2>
                    <p className="text-muted-foreground">{featured.data.description}</p>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                      Ler artigo <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </Card>
            </Link>

            {rest.length > 0 && (
              <ul className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((post) => (
                  <li key={post.url}>
                    <Link href={post.url} className="block h-full">
                      <Card className="flex h-full flex-col transition-colors hover:border-primary/40">
                        <CardHeader>
                          <CardTitle className="text-lg leading-snug">
                            {post.data.title}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col gap-3">
                          <p className="flex-1 text-sm text-muted-foreground">
                            {post.data.description}
                          </p>
                          <time
                            dateTime={post.data.date}
                            className="text-xs text-muted-foreground"
                          >
                            {formatDate(post.data.date)}
                          </time>
                        </CardContent>
                      </Card>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
