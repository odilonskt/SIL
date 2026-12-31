import { getTranslations } from "next-intl/server";

import { JsonLdScript } from "@/components/seo/json-ld-script";
import { absoluteUrl, SITE_NAME } from "@/lib/seo";
import { faqPage, softwareApplication } from "@/lib/structured-data";

import { FAQ_ITEMS } from "./faq-section";

/**
 * JSON-LD verdadeiro: Organization, WebSite, FAQPage e SoftwareApplication só com o
 * texto visível da home, sem dados de prova social (sem dado real).
 */
export async function HomeJsonLd() {
  const nav = await getTranslations("Nav");
  const t = await getTranslations("FAQ");
  const hero = await getTranslations("Hero");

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
    faqPage(
      FAQ_ITEMS.map(({ key }) => ({
        pergunta: t(`${key}.question`),
        resposta: t(`${key}.answer`),
      }))
    ),
    // Mesma descrição do parágrafo do hero, que fica visível logo abaixo do h1.
    softwareApplication({ name: nav("brand"), description: hero("description") }),
  ];

  return <JsonLdScript data={data} />;
}
