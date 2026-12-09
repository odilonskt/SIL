import { getTranslations } from "next-intl/server";

import { JsonLdScript } from "@/components/seo/json-ld-script";
import { absoluteUrl, SITE_NAME } from "@/lib/seo";

import { FAQ_ITEMS } from "./faq-section";

/** JSON-LD verdadeiro: só Organization e FAQPage do texto visível, sem dados de prova social (sem dado real). */
export async function HomeJsonLd() {
  const nav = await getTranslations("Nav");
  const t = await getTranslations("FAQ");

  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: nav("brand"),
      url: absoluteUrl("/"),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: absoluteUrl("/"),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map(({ key }) => ({
        "@type": "Question",
        name: t(`${key}.question`),
        acceptedAnswer: { "@type": "Answer", text: t(`${key}.answer`) },
      })),
    },
  ];

  return <JsonLdScript data={data} />;
}
