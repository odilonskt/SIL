import { readFileSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import { renderWithIntl } from "@/test-utils/intl";

import pt from "../../../messages/pt.json";

import { HeroSection } from "./hero-section";
import { SHOWCASE_OFFERS } from "./showcase-offers";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));

const src = (f: string) => readFileSync(join(__dirname, f), "utf8");

describe("HeroSection", () => {
  it("tem um único CTA primário Começar grátis para /register", async () => {
    renderWithIntl(await HeroSection());
    const links = screen.getAllByRole("link", { name: /Começar/ });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("Começar grátis");
    expect(links[0]).toHaveAttribute("href", "/register");
  });

  it("usa 2 colunas em md+ e uma só no mobile, com a pilha de ofertas à direita", async () => {
    const { container } = renderWithIntl(await HeroSection());
    expect(container.querySelector(".md\\:grid-cols-2")).not.toBeNull();
    expect(screen.getByRole("region", { name: pt.Showcase.carouselLabel })).toBeInTheDocument();
  });

  it("a pilha tem todas as ofertas e só a da frente acessível", async () => {
    const { container } = renderWithIntl(await HeroSection());
    const items = container.querySelectorAll("ul > li[data-front]");
    expect(items).toHaveLength(SHOWCASE_OFFERS.length);
    expect(
      [...items].filter(
        (li) => li.getAttribute("aria-hidden") === "true" && li.hasAttribute("inert")
      )
    ).toHaveLength(SHOWCASE_OFFERS.length - 1);
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("tem botão visível de pausa e o selo Exemplo com o aviso de valores ilustrativos", async () => {
    renderWithIntl(await HeroSection());
    const btn = screen.getByRole("button", { name: pt.Showcase.pauseMotion });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText(pt.Showcase.example).length).toBeGreaterThan(0);
    expect(screen.getAllByText(pt.Showcase.disclaimer).length).toBeGreaterThan(0);
  });

  it("tem um único destaque neon (glow-primary) com a logo decorativa", async () => {
    const { container } = renderWithIntl(await HeroSection());
    const glow = container.querySelectorAll(".glow-primary");
    expect(glow).toHaveLength(1);
    expect(glow[0].querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("mantém a barra de garantias sem alegações", async () => {
    renderWithIntl(await HeroSection());
    expect(screen.getByRole("list", { name: pt.Hero.guarantees.label })).toBeInTheDocument();
    expect(JSON.stringify(pt.Hero)).not.toMatch(/avalia|#1|em massa|\d\s?%/i);
  });

  it("sem data:image, sem magicui, sem sombra nem preço literal", () => {
    const f = src("hero-section.tsx");
    expect(f).not.toContain("data:image");
    expect(f).not.toMatch(/R\$\s*\d/);
    expect(f).not.toMatch(/magicui|backdrop-blur|shadow|hover:scale/);
  });
});
