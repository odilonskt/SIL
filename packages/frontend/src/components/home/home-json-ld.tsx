import { getLocale, getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";
import { serializeJsonLd } from "@/lib/json-ld";
import { absoluteUrl, SITE_NAME } from "@/lib/seo";

import { FAQ_ITEMS } from "./faq-section";

/** JSON-LD verdadeiro: Organization, WebSite, SoftwareApplication (sem preço) e FAQPage do texto visível, sem prova social. */
export async function HomeJsonLd() {
  const nav = await getTranslations("Nav");
  const t = await getTranslations("FAQ");
  const seo = await getTranslations("Seo");
  const url = absoluteUrl(localePath("/", (await getLocale()) as Locale));

  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: nav("brand"),
      url,
    },
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description: seo("description"),
      keywords: seo("keywords"),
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

  return (
    <script
      type="application/ld+json"
      // "<" escapado (serializeJsonLd): o texto das mensagens nunca fecha a tag <script>.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
