import { render } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { FAQ_ITEMS } from "./faq-section";
import { HomeJsonLd } from "./home-json-ld";

// Trocável por teste: o caso de XSS injeta um texto hostil numa pergunta do FAQ.
let mockMessages: typeof pt = pt;

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: mockMessages, namespace } as never)),
}));

async function renderJsonLd(): Promise<{
  html: string;
  json: string;
  parsed: Record<string, unknown>[];
}> {
  const { container } = render(await HomeJsonLd());
  const script = container.querySelector('script[type="application/ld+json"]');
  const json = script?.textContent ?? "";
  return {
    html: container.innerHTML,
    json,
    parsed: JSON.parse(json) as Record<string, unknown>[],
  };
}

type FaqPage = { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };

describe("HomeJsonLd", () => {
  afterEach(() => {
    mockMessages = pt;
  });

  it("tem Organization e FAQPage com as perguntas do idioma atual", async () => {
    const { parsed } = await renderJsonLd();
    expect(parsed.map((d) => d["@type"])).toEqual([
      "Organization",
      "WebSite",
      "FAQPage",
      "SoftwareApplication",
    ]);
    const faq = parsed[2] as FaqPage;
    expect(faq.mainEntity).toHaveLength(FAQ_ITEMS.length);
    expect(faq.mainEntity[0].name).toBe(pt.FAQ.beginners.question);
    expect(faq.mainEntity[0].acceptedAnswer.text).toBe(pt.FAQ.beginners.answer);
  });

  it("SoftwareApplication usa a marca e o texto visível do hero", async () => {
    const { parsed } = await renderJsonLd();
    const app = parsed[3];
    expect(app.name).toBe(pt.Nav.brand);
    expect(app.description).toBe(pt.Hero.description);
    expect(app.operatingSystem).toBe("Web");
  });

  it("nunca tem AggregateRating, Review nem preço (sem dado real no HTML do servidor)", async () => {
    const { json } = await renderJsonLd();
    expect(json).not.toMatch(/AggregateRating|"Review"|ratingValue|reviewBody/);
    expect(json).not.toMatch(/"offers"|"price"/);
  });

  it("um texto com </script> no FAQ não fecha a tag e o JSON volta íntegro", async () => {
    const xss = "</script><img src=x onerror=alert(1)>";
    mockMessages = {
      ...pt,
      FAQ: { ...pt.FAQ, beginners: { ...pt.FAQ.beginners, question: xss } },
    };

    const { html, json, parsed } = await renderJsonLd();

    // O único </script> do HTML é o que fecha a própria tag, no fim.
    expect(html.match(/<\/script/gi)).toHaveLength(1);
    expect(html.trimEnd().endsWith("</script>")).toBe(true);
    expect(html).not.toContain("<img");
    expect(json).not.toMatch(/[<>&]/);
    expect((parsed[2] as FaqPage).mainEntity[0].name).toBe(xss);
  });
});
