import sitemap from "./sitemap";

jest.mock("@/lib/source", () => ({
  getBlogPosts: () => [{ url: "/blog/post-um", data: { date: "2026-01-02" } }],
  docsSource: { getPages: () => [{ url: "/docs" }, { url: "/docs/primeiros-passos" }] },
}));

describe("sitemap", () => {
  it("lista páginas públicas, posts e docs, sem duplicar /docs nem áreas logadas", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
    const urls = sitemap().map((e) => e.url);
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://exemplo.com.br/",
        "https://exemplo.com.br/precos",
        "https://exemplo.com.br/blog/post-um",
        "https://exemplo.com.br/docs/primeiros-passos",
      ]),
    );
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://exemplo.com.br/en",
        "https://exemplo.com.br/ja/precos",
        "https://exemplo.com.br/ar",
      ]),
    );
    expect(urls.filter((u) => u === "https://exemplo.com.br/docs")).toHaveLength(1);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.some((u) => /dashboard|login|settings|admin/.test(u))).toBe(false);
  });

  it("cada versão traduzida lista todas as outras e x-default (hreflang recíproco)", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
    const entries = sitemap().filter((e) => e.alternates);
    expect(entries).toHaveLength(14); // 7 idiomas x (home + preços)
    for (const entry of entries) {
      const langs = entry.alternates?.languages as Record<string, string>;
      expect(Object.keys(langs).toSorted()).toEqual(
        ["ar", "en", "es", "ja", "ko", "pt", "x-default", "zh"].toSorted(),
      );
      expect(Object.values(langs)).toContain(entry.url);
    }
    const home = entries.find((e) => e.url === "https://exemplo.com.br/en");
    expect((home?.alternates?.languages as Record<string, string>)["x-default"]).toBe(
      "https://exemplo.com.br/",
    );
  });
});
