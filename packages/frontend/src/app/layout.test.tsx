import { getLocale } from "next-intl/server";

import RootLayout from "./layout";

jest.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-nonce": "n1" })),
}));
jest.mock("next/font/google", () => ({ Inter: () => ({ variable: "inter" }) }));
jest.mock("next-intl", () => ({ NextIntlClientProvider: () => null }));
jest.mock("next-intl/server", () => ({ getLocale: jest.fn() }));
jest.mock("./providers", () => ({ Providers: () => null }));

describe("RootLayout", () => {
  it.each([
    ["pt", "ltr"],
    ["en", "ltr"],
    ["ar", "rtl"],
  ])("define lang=%s e dir=%s no <html>", async (locale, dir) => {
    (getLocale as jest.Mock).mockResolvedValue(locale);
    const html = await RootLayout({ children: null });
    expect(html.type).toBe("html");
    expect(html.props.lang).toBe(locale);
    expect(html.props.dir).toBe(dir);
  });
});
