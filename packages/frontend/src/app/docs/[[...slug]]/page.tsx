import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { docsSource } from "@/lib/source";

/** Componentes que as páginas MDX podem usar: os padrão (Card, Cards, Callout...) + passos, sanfona e abas. */
const mdxComponents = { ...defaultMdxComponents, Accordion, Accordions, Step, Steps, Tab, Tabs };

interface DocPageProps {
  params: Promise<{ slug?: string[] }>;
}

export default async function Page({ params }: Readonly<DocPageProps>) {
  const { slug } = await params;
  const page = docsSource.getPage(slug);
  if (!page) {
    notFound();
  }

  const MDX = page.data.body;

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <MDX components={mdxComponents} />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  return docsSource.generateParams();
}

export async function generateMetadata({ params }: Readonly<DocPageProps>): Promise<Metadata> {
  const { slug } = await params;
  const page = docsSource.getPage(slug);
  if (!page) {
    return { title: "Página não encontrada | SIL" };
  }
  return {
    title: `${page.data.title} | Documentação SIL`,
    description: page.data.description,
    alternates: { canonical: page.url },
  };
}
