import { locales } from "@/i18n/config";

import { absoluteUrl, getSiteUrl, getVerification, localizedAlternates, NOINDEX_PREFIXES, OG_LOCALES, PUBLIC_STATIC_PATHS } from "./seo";

describe("seo", () => {
  const original = process.env.NEXT_PUBLIC_APP_URL;
  afterEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = original;
  });

  it("usa NEXT_PUBLIC_APP_URL sem barra final", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br/";
    expect(getSiteUrl()).toBe("https://exemplo.com.br");
    expect(absoluteUrl("/precos")).toBe("https://exemplo.com.br/precos");
    expect(absoluteUrl("blog")).toBe("https://exemplo.com.br/blog");
  });

  it("cai em localhost quando a variável não existe", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getSiteUrl()).toBe("http://localhost:3000");
  });

  it("tem locale Open Graph para todos os idiomas do site", () => {
    for (const locale of locales) {
      expect(OG_LOCALES[locale]).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
    }
  });

  it("nenhuma página pública está na lista de noindex", () => {
    for (const path of PUBLIC_STATIC_PATHS) {
      const blocked = (NOINDEX_PREFIXES as readonly string[]).some(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`),
      );
      expect(blocked).toBe(false);
    }
  });

  it("localizedAlternates: canonical do idioma atual, hreflang de todos e x-default em pt", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
    const alt = localizedAlternates("/precos", "en");
    expect(alt.canonical).toBe("https://exemplo.com.br/en/precos");
    expect(alt.languages).toMatchObject({
      pt: "https://exemplo.com.br/precos",
      ja: "https://exemplo.com.br/ja/precos",
      "x-default": "https://exemplo.com.br/precos",
    });
    expect(Object.keys(alt.languages)).toHaveLength(8);
  });

  it("verificação de Google e Bing só aparece quando a variável existe", () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
    delete process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;
    expect(getVerification()).toEqual({});
    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION = " abc123 ";
    process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION = "def456";
    expect(getVerification()).toEqual({ google: "abc123", other: { "msvalidate.01": "def456" } });
    delete process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
    delete process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;
  });

  it("títulos e descrições do SEO cabem no resultado do Google", () => {
    const limit = (code: string) => (["zh", "ja", "ko"].includes(code) ? 90 : 160);
    for (const code of locales) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const seo = (require(`../../messages/${code}.json`) as { Seo: Record<string, string> }).Seo;
      expect(seo.title.length).toBeLessThanOrEqual(60);
      expect(seo.description.length).toBeLessThanOrEqual(limit(code));
    }
  });
});
