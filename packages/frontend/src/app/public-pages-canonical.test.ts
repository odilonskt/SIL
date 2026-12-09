import type { Metadata } from "next";
import { createTranslator } from "use-intl/core";

import { PUBLIC_STATIC_PATHS } from "@/lib/seo";

import pt from "../../messages/pt.json";

import { metadata as blogMetadata } from "./blog/page";
import { metadata as helpMetadata } from "./help/page";
import { metadata as homeMetadata } from "./page";
import { generateMetadata as pricingMetadata } from "./precos/page";
import { metadata as privacyMetadata } from "./privacy/page";
import { generateMetadata as statusMetadata } from "./status/page";
import { metadata as termsMetadata } from "./terms/page";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

jest.mock("@/lib/source", () => ({ getBlogPosts: () => [], docsSource: { getPages: () => [] } }));

/**
 * Canonical de cada página pública fixa do sitemap (#700). Uma página nova em
 * PUBLIC_STATIC_PATHS sem entrada aqui faz o primeiro teste falhar.
 * /docs fica de fora: a página importa o fumadocs-ui (ESM), que o Jest não carrega;
 * o canonical dela vem de `page.url` em docs/[[...slug]]/page.tsx.
 */
const PAGES: Record<string, () => Metadata | Promise<Metadata>> = {
  "/": () => homeMetadata,
  "/precos": pricingMetadata,
  "/blog": () => blogMetadata,
  "/help": () => helpMetadata,
  "/status": statusMetadata,
  "/privacy": () => privacyMetadata,
  "/terms": () => termsMetadata,
};

describe("canonical das páginas públicas", () => {
  it("toda página pública fixa (menos /docs) está coberta por este teste", () => {
    const byName = (a: string, b: string): number => a.localeCompare(b);
    const expected = PUBLIC_STATIC_PATHS.filter((path) => path !== "/docs").toSorted(byName);
    expect(Object.keys(PAGES).toSorted(byName)).toEqual(expected);
  });

  it.each(Object.entries(PAGES))("%s aponta o canonical para si mesma", async (path, load) => {
    const metadata = await load();
    expect(metadata.alternates?.canonical).toBe(path);
  });

  it("/status tem título e descrição próprios, não os do layout", async () => {
    const metadata = await statusMetadata();
    expect(metadata.title).toBe(`${pt.Status.heading} | SIL`);
    expect(metadata.description).toBe(pt.Status.metaDescription);
  });
});
