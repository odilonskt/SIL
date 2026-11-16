import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { FAQ_ITEMS } from "./faq-section";
import { HomeJsonLd } from "./home-json-ld";

jest.mock("next-intl/server", () => ({
  getLocale: () => Promise.resolve("pt"),
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

async function data() {
  const el = await HomeJsonLd();
  const json = el.props.dangerouslySetInnerHTML.__html as string;
  return { json, parsed: JSON.parse(json) as Record<string, unknown>[] };
}

describe("HomeJsonLd", () => {
  it("tem Organization e FAQPage com as perguntas do idioma atual", async () => {
    const { parsed } = await data();
    expect(parsed.map((d) => d["@type"])).toEqual([
      "Organization",
      "WebSite",
      "SoftwareApplication",
      "FAQPage",
    ]);
    const faq = parsed[3] as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(faq.mainEntity).toHaveLength(FAQ_ITEMS.length);
    expect(faq.mainEntity[0].name).toBe(pt.FAQ.beginners.question);
    expect(faq.mainEntity[0].acceptedAnswer.text).toBe(pt.FAQ.beginners.answer);
  });

  it("nunca tem AggregateRating nem Review (sem dado real)", async () => {
    const { json } = await data();
    expect(json).not.toMatch(/AggregateRating|"Review"|ratingValue|reviewBody/);
  });

  it("não deixa o texto fechar a tag script", async () => {
    const { json } = await data();
    expect(json).not.toContain("<");
  });

  it("SoftwareApplication não traz preço, oferta nem nota (sem dado real)", async () => {
    const { parsed } = await data();
    const app = parsed.find((d) => d["@type"] === "SoftwareApplication") as Record<string, unknown>;
    expect(app.description).toBe(pt.Seo.description);
    expect(app.keywords).toBe(pt.Seo.keywords);
    expect(app).not.toHaveProperty("offers");
    expect(app).not.toHaveProperty("aggregateRating");
  });
});
