import { absoluteUrl, SITE_NAME } from "@/lib/seo";

/**
 * Montadores de JSON-LD (schema.org). Só entram dados que a página mostra:
 * nada de nota, avaliação, preço ou número que não esteja visível (regra da #700).
 * Para emitir, passe o resultado ao `<JsonLdScript data={...} />`.
 */

export interface BreadcrumbEntry {
  /** Texto exibido no breadcrumb da página. */
  name: string;
  /** Caminho relativo ("/blog"); vira URL absoluta. */
  path: string;
}

/** BreadcrumbList na mesma ordem e com os mesmos rótulos do breadcrumb visível. */
export function breadcrumbList(entries: readonly BreadcrumbEntry[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: entries.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.name,
      item: absoluteUrl(entry.path),
    })),
  };
}

/**
 * SoftwareApplication do SIL. Sem `offers`: os preços vêm da API no navegador
 * (PricingMatrix), então o HTML do servidor não os mostra.
 */
export function softwareApplication({
  name,
  description,
}: Readonly<{ name: string; description: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name,
    description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: absoluteUrl("/"),
  };
}

/**
 * BlogPosting com o que o post mostra: título, resumo, datas e assinatura. `dateModified` só quando a página mostra
 * a revisão. A assinatura do blog é da equipe, não de uma pessoa.
 */
export function blogPosting({
  title,
  description,
  path,
  date,
  updated,
  author,
}: Readonly<{
  title: string;
  description?: string;
  path: string;
  date: string;
  updated?: string;
  author?: string;
}>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    datePublished: date,
    dateModified: updated,
    mainEntityOfPage: absoluteUrl(path),
    author: author ? { "@type": "Organization", name: author } : undefined,
    publisher: { "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/") },
  };
}

/** FAQPage com as mesmas perguntas e respostas visíveis na página. */
export function faqPage(
  items: readonly { pergunta: string; resposta: string }[]
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(({ pergunta, resposta }) => ({
      "@type": "Question",
      name: pergunta,
      acceptedAnswer: { "@type": "Answer", text: resposta },
    })),
  };
}
