import { isLocalizedPath, localePath, parseLocalePrefix, preferredLocale } from "./paths";

describe("i18n/paths", () => {
  it("pt fica sem prefixo; outros idiomas prefixam só páginas localizadas", () => {
    expect(localePath("/", "pt")).toBe("/");
    expect(localePath("/", "en")).toBe("/en");
    expect(localePath("/precos", "ja")).toBe("/ja/precos");
    expect(localePath("/#faq", "es")).toBe("/es#faq");
    expect(localePath("/docs", "en")).toBe("/docs");
    expect(localePath("/login", "ar")).toBe("/login");
  });

  it("separa o prefixo de idioma do resto do caminho", () => {
    expect(parseLocalePrefix("/en")).toEqual({ locale: "en", rest: "/" });
    expect(parseLocalePrefix("/en/")).toEqual({ locale: "en", rest: "/" });
    expect(parseLocalePrefix("/ko/precos")).toEqual({ locale: "ko", rest: "/precos" });
    expect(parseLocalePrefix("/precos")).toEqual({ locale: null, rest: "/precos" });
    expect(parseLocalePrefix("/english")).toEqual({ locale: null, rest: "/english" });
    expect(parseLocalePrefix("/")).toEqual({ locale: null, rest: "/" });
  });

  it("só / e /precos são localizadas", () => {
    expect(isLocalizedPath("/")).toBe(true);
    expect(isLocalizedPath("/precos")).toBe(true);
    expect(isLocalizedPath("/blog")).toBe(false);
  });

  it("idioma preferido: cookie, depois Accept-Language, senão pt", () => {
    expect(preferredLocale("ja", "en-US")).toBe("ja");
    expect(preferredLocale(undefined, "es-MX,es;q=0.9")).toBe("es");
    expect(preferredLocale("xx", "fr-FR")).toBe("pt");
    expect(preferredLocale(undefined, null)).toBe("pt");
  });
});
