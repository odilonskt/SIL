import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { blogSource, getBlogPosts } from "@/lib/source";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getBlogPosts().map((post) => ({ slug: post.slugs[0] }));
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = blogSource.getPage([slug]);
  if (!page) {
    return { title: "Post não encontrado | FeedBack Pro" };
  }
  return {
    title: `${page.data.title} | Blog FeedBack Pro`,
    description: page.data.description,
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const page = blogSource.getPage([slug]);

  if (!page || !page.data.published) {
    notFound();
  }

  const MDX = page.data.body;

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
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
        <time dateTime={page.data.date}>
          {new Date(page.data.date).toLocaleDateString("pt-BR", {
            day: "2-digit",
            month: "long",
            year: "numeric",
          })}
        </time>
        {page.data.author ? ` · ${page.data.author}` : ""}
      </p>

      <div className="prose prose-sm mt-8 max-w-none">
        <MDX components={defaultMdxComponents} />
      </div>

      <div className="mt-12 border-t border-border pt-6 text-sm">
        <Link href="/blog" className="font-medium text-primary hover:underline">
          Voltar pro blog
        </Link>
      </div>
    </main>
  );
}
