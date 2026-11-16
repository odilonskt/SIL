import { getLocale, getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";
import { absoluteUrl, SITE_NAME } from "@/lib/seo";

import { FAQ_ITEMS } from "./faq-section";

/** JSON-LD verdadeiro: só Organization e FAQPage do texto visível, sem dados de prova social (sem dado real). */
export async function HomeJsonLd() {
  const nav = await getTranslations("Nav");
  const t = await getTranslations("FAQ");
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
      // "<" escapado para o texto das mensagens nunca fechar a tag <script>.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll("<", "\u003c") }}
    />
  );
}
