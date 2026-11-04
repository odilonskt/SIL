import { getTranslations } from "next-intl/server";

import { FAQ_ITEMS } from "./faq-section";

/** JSON-LD verdadeiro: só Organization e FAQPage do texto visível, sem dados de prova social (sem dado real). */
export async function HomeJsonLd() {
  const nav = await getTranslations("Nav");
  const t = await getTranslations("FAQ");

  const data = [
    { "@context": "https://schema.org", "@type": "Organization", name: nav("brand") },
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
