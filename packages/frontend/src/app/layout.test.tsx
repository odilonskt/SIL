import { getLocale } from "next-intl/server";

import RootLayout, { generateMetadata } from "./layout";

jest.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-nonce": "n1" })),
}));
jest.mock("next/font/google", () => ({ Inter: () => ({ variable: "inter" }) }));
jest.mock("next-intl", () => ({ NextIntlClientProvider: () => null }));
jest.mock("next-intl/server", () => ({
  getLocale: jest.fn(),
  getTranslations: () => Promise.resolve((key: string) => `Seo.${key}`),
}));
jest.mock("./providers", () => ({ Providers: () => null }));

describe("RootLayout", () => {
  it.each([
    ["pt", "ltr"],
    ["en", "ltr"],
    ["ar", "rtl"],
  ])("define lang=%s e dir=%s no <html>", async (locale, dir) => {
    (getLocale as jest.Mock).mockResolvedValue(locale);
    const html = (await RootLayout({ children: null })) as React.ReactElement<
      Record<"lang" | "dir", string>
    >;
    expect(html.type).toBe("html");
    expect(html.props.lang).toBe(locale);
    expect(html.props.dir).toBe(dir);
  });

  it("define metadataBase, Open Graph no idioma atual e Twitter card", async () => {
    (getLocale as jest.Mock).mockResolvedValue("ja");
    const meta = await generateMetadata();
    expect(meta.metadataBase).toBeInstanceOf(URL);
    expect(meta.title).toBe("Seo.title");
    expect(meta.description).toBe("Seo.description");
    expect(meta.openGraph).toMatchObject({ type: "website", siteName: "SIL", locale: "ja_JP" });
    expect(meta.twitter).toMatchObject({ card: "summary" });
  });
});
