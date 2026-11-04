import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen, within } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import { SiteHeader } from "./site-header";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
  getLocale: () => Promise.resolve("pt"),
}));
jest.mock("@/components/home/language-switcher", () => ({ LanguageSwitcher: () => null }));
jest.mock("@/components/home/mobile-nav", () => ({ MobileNav: () => null }));
jest.mock("@/components/home/theme-toggle-button", () => ({ ThemeToggleButton: () => null }));

describe("SiteHeader", () => {
  it("tem landmarks, skip link e CTA único para /register", async () => {
    render(await SiteHeader());
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: pt.Nav.mainNav })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: pt.Nav.skipToContent })).toHaveAttribute(
      "href",
      "#conteudo-principal"
    );
    expect(screen.getByRole("link", { name: "Começar grátis" })).toHaveAttribute(
      "href",
      "/register"
    );
  });

  it("âncoras funcionam fora da home e /precos está no menu", async () => {
    render(await SiteHeader());
    const nav = screen.getByRole("navigation", { name: pt.Nav.mainNav });
    expect(within(nav).getByRole("link", { name: pt.Nav.features })).toHaveAttribute(
      "href",
      "/#recursos"
    );
    expect(within(nav).getByRole("link", { name: pt.Nav.integrations })).toHaveAttribute(
      "href",
      "/#integracoes"
    );
    expect(within(nav).getByRole("link", { name: pt.Nav.pricing })).toHaveAttribute(
      "href",
      "/precos"
    );
    expect(within(nav).getByRole("link", { name: pt.Nav.faq })).toHaveAttribute("href", "/#faq");
  });

  it("é sólido, sem backdrop-blur", () => {
    const src = readFileSync(join(__dirname, "site-header.tsx"), "utf8");
    expect(src).not.toContain("backdrop-blur");
  });
});
