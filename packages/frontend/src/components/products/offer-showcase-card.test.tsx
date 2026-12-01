import { readFileSync } from "node:fs";
import { join } from "node:path";

import { screen, within } from "@testing-library/react";

import { SHOWCASE_OFFERS, discountPct } from "@/components/home/showcase-offers";
import { renderWithIntl } from "@/test-utils/intl";

import { OfferShowcaseCard } from "./offer-showcase-card";

const trending = SHOWCASE_OFFERS.find((o) => o.trending)!;
const calm = SHOWCASE_OFFERS.find((o) => !o.trending)!;

const card = (offer: (typeof SHOWCASE_OFFERS)[number]) =>
  renderWithIntl(
    <ul>
      <OfferShowcaseCard offer={offer} />
    </ul>
  );

describe("OfferShowcaseCard", () => {
  it("o preço de exemplo só aparece com o selo Exemplo e o aviso de valores ilustrativos", () => {
    card(trending);
    const article = screen.getByRole("article", { name: /^Exemplo:/ });
    expect(within(article).getByText("Exemplo")).toBeVisible();
    expect(within(article).getByText(/ilustrativos/)).toBeVisible();
    const price = within(article).getByTestId("example-price");
    expect(price.textContent).toMatch(/R\$/); // formatado em runtime a partir de centavos
    expect(price).toHaveTextContent("199,00");
    expect(price).toHaveTextContent("189,00"); // Pix
    expect(price).toHaveTextContent(/10x de/);
  });

  it("mostra o valor original riscado, o desconto calculado e o link de placeholder", () => {
    card(trending);
    const original = screen.getByText(/299,00/);
    expect(original.className).toContain("line-through");
    expect(screen.getByText(`${discountPct(trending.price)}% OFF`)).toBeInTheDocument();
    expect(screen.getByText(trending.shortLink)).toBeInTheDocument();
    expect(trending.shortLink).toMatch(/\.exemplo\//); // domínio inexistente de propósito
  });

  it("mostra a chance de venda derivada do nível de vendas", () => {
    card(trending);
    expect(screen.getByText("ALTA")).toBeInTheDocument();
    expect(screen.getByText("Milhares por mês")).toBeInTheDocument();
  });

  it("badge Em alta só quando trending", () => {
    const { unmount } = card(trending);
    expect(screen.getByText("Em alta")).toBeInTheDocument();
    unmount();
    card(calm);
    expect(screen.queryByText("Em alta")).not.toBeInTheDocument();
  });

  it("marketplace aparece de forma discreta: nome em texto e logo decorativo, sem chip nem faixa coloridos", () => {
    const { container } = card(trending);
    // O nome já está no texto ao lado: o logo é decorativo (alt vazio) para o leitor de tela não repetir.
    expect(screen.queryByRole("img", { name: trending.marketplace.name })).not.toBeInTheDocument();
    expect(screen.getAllByText(trending.marketplace.name).length).toBeGreaterThan(0);
    // minimalista: só o fundo branco do logo usa estilo inline; nada na cor da marca
    expect(container.querySelector(`[style*="${trending.marketplace.color}"]`)).toBeNull();
  });

  it("a imagem do produto tem respiro em volta (padding), sem encostar na borda do bloco", () => {
    const { container } = card(trending);
    const image = container.querySelector('div.bg-muted img')!;
    expect(image.className).toMatch(/\bp-\d/);
  });

  it("leva o CTA para /register", () => {
    card(trending);
    expect(screen.getByRole("link", { name: /Gerar meu link/ })).toHaveAttribute(
      "href",
      "/register"
    );
  });

  it("nenhum valor em reais digitado nos dados, no card nem nas mensagens", () => {
    const here = (f: string) => readFileSync(join(__dirname, f), "utf8");
    const literal = /R\$\s*\d|US\$\s*\d/;
    expect(here("offer-showcase-card.tsx")).not.toMatch(literal);
    expect(here("../home/showcase-offers.ts")).not.toMatch(literal);
    for (const l of ["pt", "en", "es", "ja", "ko", "zh", "ar"]) {
      expect(here(`../../../messages/${l}.json`)).not.toMatch(literal);
    }
  });
});
