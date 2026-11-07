import type { ReactNode } from "react";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

import { LegalLastUpdated } from "./legal-last-updated";
import { type LegalSection, withSectionIds } from "./legal-sections";
import { LegalToc } from "./legal-toc";

interface LegalDocumentLayoutProps {
  title: string;
  /** Nome do documento no aviso de revisão jurídica ("Termos de Uso", "Política de Privacidade"). */
  documentName: string;
  sections: LegalSection[];
  /** Só os Termos têm versão no backend; sem isso a data não aparece. */
  showLastUpdated?: boolean;
  /** Conteúdo extra logo abaixo do aviso (ex.: ação de admin). */
  extra?: ReactNode;
}

/** Leitura em duas colunas: índice lateral (recolhível no mobile) e seções numeradas, um só h1. */
export function LegalDocumentLayout({
  title,
  documentName,
  sections,
  showLastUpdated = false,
  extra,
}: Readonly<LegalDocumentLayoutProps>) {
  const items = withSectionIds(sections);

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-4 py-16 focus:outline-none sm:px-6"
      >
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/">Início</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">{title}</h1>
        {showLastUpdated && <LegalLastUpdated />}

        <div className="mt-4 flex max-w-prose items-start gap-3 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Este é um modelo genérico de {documentName}, ainda pendente de revisão jurídica. Não
            deve ser tratado como versão final ou juridicamente vinculante até essa revisão.
          </p>
        </div>

        {extra}

        <div className="mt-10 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
          <aside>
            <LegalToc sections={items} />
          </aside>

          <article className="max-w-prose">
            {items.map((section) => (
              <section key={section.id} className="mb-10 last:mb-0">
                <h2
                  id={section.id}
                  tabIndex={-1}
                  className="scroll-mt-24 text-xl font-semibold tracking-tight focus:outline-none"
                >
                  {section.title}
                </h2>
                <div className="mt-3 space-y-3">
                  {section.paragraphs.map((paragraph, index) => (
                    <p key={index} className="text-sm leading-relaxed text-muted-foreground">
                      {paragraph}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </article>
        </div>

        <div className="mt-12 border-t border-border pt-6 text-sm">
          <Link
            href="/register"
            className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
          >
            Voltar para o cadastro
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
