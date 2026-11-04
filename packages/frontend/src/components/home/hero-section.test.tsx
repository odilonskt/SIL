import { readFileSync } from "node:fs";
import { join } from "node:path";

import { screen, within } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import { renderWithIntl } from "@/test-utils/intl";

import pt from "../../../messages/pt.json";

import { HeroSection } from "./hero-section";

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

  it("usa 2 colunas em md+ e o carrossel existente no mobile", async () => {
    const { container } = renderWithIntl(await HeroSection());
    expect(container.querySelector(".md\\:grid-cols-2")).not.toBeNull();
    expect(screen.getAllByRole("region", { name: pt.Showcase.carouselLabel })).toHaveLength(1);
    expect(screen.getAllByRole("list", { name: pt.Showcase.carouselLabel })).toHaveLength(1);
  });

  it("a pilha tem só a carta da frente interativa e todas rotuladas Exemplo", async () => {
    renderWithIntl(await HeroSection());
    const stack = screen.getByRole("list", { name: pt.Showcase.carouselLabel });
    const cards = stack.querySelectorAll(":scope > li");
    expect(cards).toHaveLength(3);
    expect([...cards].filter((li) => li.hasAttribute("inert"))).toHaveLength(2);
    expect(within(stack).getAllByText(pt.Showcase.example).length).toBeGreaterThan(0);
  });

  it("mantém o aviso de valores ilustrativos e a barra de garantias sem alegações", async () => {
    renderWithIntl(await HeroSection());
    expect(screen.getByText(pt.Showcase.disclaimer)).toBeInTheDocument();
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
