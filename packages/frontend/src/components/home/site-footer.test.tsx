import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen, within } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { SiteFooter } from "./site-footer";

jest.mock("next-intl/server", () => ({
  getLocale: () => Promise.resolve("pt"),
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("./language-switcher", () => ({
  LanguageSwitcher: () => <button type="button">Idioma</button>,
}));

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];
const CLAIMS = [/\d\s*\+/, /#\s?1(?!\d)/, /avalia|review|rating/i, /100\s?%|brasileira|certific/i];
const read = (l: string) =>
  JSON.parse(readFileSync(join(__dirname, `../../../messages/${l}.json`), "utf8")) as Record<
    string,
    Record<string, string>
  >;

describe("SiteFooter", () => {
  it("é contentinfo com navs rotuladas e seletor de idioma", async () => {
    render(await SiteFooter());
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getAllByRole("navigation").length).toBeGreaterThanOrEqual(3);
    for (const nav of within(footer).getAllByRole("navigation")) {
      expect(nav).toHaveAttribute("aria-label");
    }
    expect(within(footer).getByRole("button", { name: "Idioma" })).toBeInTheDocument();
  });

  it("só linka rotas internas que existem em src/app, com alvo de 44 px", async () => {
    render(await SiteFooter());
    const links = within(screen.getByRole("contentinfo")).getAllByRole("link");
    for (const a of links) {
      const href = a.getAttribute("href") ?? "";
      expect(href).toMatch(/^\//);
      const dir = join(__dirname, "../../app", href === "/" ? "" : href);
      expect(existsSync(dir)).toBe(true);
      if (href !== "/") {
        expect(a.className).toContain("min-h-11");
      }
    }
  });

  it("mostra o ano atual e a marca, sem alegações", async () => {
    render(await SiteFooter());
    expect(
      screen.getByText(new RegExp(`${new Date().getFullYear()} ${pt.Nav.brand}`))
    ).toBeInTheDocument();
  });
});

describe("varredura de alegações (Footer, 7 idiomas)", () => {
  it.each(LOCALES)("%s tem as chaves de pt e nenhuma alegação", (l) => {
    const f = read(l).Footer;
    expect(Object.keys(f)).toEqual(Object.keys(pt.Footer));
    for (const re of CLAIMS) {
      expect(JSON.stringify(f)).not.toMatch(re);
    }
  });
});
