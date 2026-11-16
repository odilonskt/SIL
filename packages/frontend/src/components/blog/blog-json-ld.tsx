import { serializeJsonLd } from "@/lib/json-ld";
import { absoluteUrl, SITE_NAME } from "@/lib/seo";

interface BlogJsonLdProps {
  title: string;
  description: string;
  url: string;
  date: string;
  author?: string;
  keywords?: string[];
}

/** BlogPosting + trilha de navegação do texto visível do post; sem avaliação, nota nem dado inventado. */
export function BlogJsonLd({ title, description, url, date, author, keywords }: Readonly<BlogJsonLdProps>) {
  const pageUrl = absoluteUrl(url);
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: title,
      description,
      url: pageUrl,
      mainEntityOfPage: pageUrl,
      datePublished: date,
      inLanguage: "pt-BR",
      ...(keywords?.length ? { keywords: keywords.join(", ") } : {}),
      author: { "@type": "Organization", name: author ?? SITE_NAME },
      publisher: { "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/") },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Início", item: absoluteUrl("/") },
        { "@type": "ListItem", position: 2, name: "Blog", item: absoluteUrl("/blog") },
        { "@type": "ListItem", position: 3, name: title, item: pageUrl },
      ],
    },
  ];

  return (
    <script
      type="application/ld+json"
      // "<" escapado (serializeJsonLd): o texto do post nunca fecha a tag <script>.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
