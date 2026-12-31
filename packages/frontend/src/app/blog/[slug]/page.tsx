import defaultMdxComponents from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { JsonLdScript } from "@/components/seo/json-ld-script";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { blogSource, getBlogPosts } from "@/lib/source";
import { blogPosting, breadcrumbList, faqPage } from "@/lib/structured-data";

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getBlogPosts().map((post) => ({ slug: post.slugs[0] }));
}

export async function generateMetadata({ params }: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = blogSource.getPage([slug]);
  if (!page) {
    return { title: "Post não encontrado | SIL" };
  }
  return {
    title: `${page.data.title} | Blog SIL`,
    description: page.data.description,
    alternates: { canonical: page.url },
    openGraph: {
      type: "article",
      title: page.data.title,
      description: page.data.description,
      publishedTime: page.data.date,
      ...(page.data.author ? { authors: [page.data.author] } : {}),
    },
  };
}

export default async function BlogPostPage({ params }: Readonly<BlogPostPageProps>) {
  const { slug } = await params;
  const page = blogSource.getPage([slug]);

  if (!page?.data.published) {
    notFound();
  }

  const MDX = page.data.body;
  const faq = page.data.faq ?? [];
  const formatDate = (date: string) =>
    // `timeZone: "UTC"`: a data do post não tem hora, e no fuso do Brasil ela voltaria um dia.
    new Date(date).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="mx-auto max-w-2xl px-4 py-16 focus:outline-none sm:px-6"
      >
        {/* Mesmos rótulos e ordem do breadcrumb visível logo abaixo. */}
        <JsonLdScript
          data={[
            breadcrumbList([
              { name: "Início", path: "/" },
              { name: "Blog", path: "/blog" },
              { name: page.data.title, path: page.url },
            ]),
            blogPosting({
              title: page.data.title,
              description: page.data.description,
              path: page.url,
              date: page.data.date,
              updated: page.data.updated,
              author: page.data.author,
            }),
            ...(faq.length > 0 ? [faqPage(faq)] : []),
          ]}
        />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/">Início</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/blog">Blog</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{page.data.title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">
          {page.data.title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          <time dateTime={page.data.date}>{formatDate(page.data.date)}</time>
          {page.data.updated && (
            <>
              {" · Atualizado em "}
              <time dateTime={page.data.updated}>{formatDate(page.data.updated)}</time>
            </>
          )}
          {page.data.author ? ` · ${page.data.author}` : ""}
        </p>

        <div className="prose prose-sm mt-8 max-w-none">
          <MDX components={defaultMdxComponents} />
        </div>

        {faq.length > 0 && (
          <section aria-labelledby="faq-heading" className="mt-10 space-y-4">
            <h2 id="faq-heading" className="text-xl font-semibold tracking-tight">
              Perguntas frequentes
            </h2>
            {faq.map(({ pergunta, resposta }) => (
              <div key={pergunta} className="space-y-1">
                <h3 className="font-medium">{pergunta}</h3>
                <p className="text-sm text-muted-foreground">{resposta}</p>
              </div>
            ))}
          </section>
        )}

        <div className="mt-12 border-t border-border pt-6 text-sm">
          <Link
            href="/blog"
            className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
          >
            Voltar pro blog
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
