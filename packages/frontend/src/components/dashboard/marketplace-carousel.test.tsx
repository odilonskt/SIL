import { act, fireEvent, render, screen } from "@testing-library/react";

import { MarketplaceCarousel } from "./marketplace-carousel";

jest.mock("./marketplace-logos", () => {
  const Logo = () => <svg />;
  return {
    AmazonLogo: Logo,
    MercadoLivreLogo: Logo,
    ShopeeLogo: Logo,
    AliExpressLogo: Logo,
    EbayLogo: Logo,
    EtsyLogo: Logo,
    TikTokShopLogo: Logo,
    AwinLogo: Logo,
  };
});

// 1280 px => 3 marketplaces por vez => 8 - 3 + 1 = 6 posições.
const POSITIONS = 6;

function indicators(): HTMLElement[] {
  return screen.getAllByRole("button", { name: /^Ir para o grupo \d+ de \d+$/ });
}

describe("MarketplaceCarousel", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1280,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("nomeia os botões de anterior e próximo (um par por viewport)", () => {
    render(<MarketplaceCarousel />);

    expect(screen.getAllByRole("button", { name: "Marketplaces anteriores" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Próximos marketplaces" })).toHaveLength(2);
  });

  it("não tem nenhum botão com nome vazio", () => {
    render(<MarketplaceCarousel />);

    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAccessibleName();
    }
  });

  it("tem um indicador por posição, com aria-current só no ativo", () => {
    render(<MarketplaceCarousel />);

    const dots = indicators();
    expect(dots).toHaveLength(POSITIONS);
    dots.forEach((dot, idx) => {
      expect(dot).toHaveAccessibleName(`Ir para o grupo ${idx + 1} de ${POSITIONS}`);
      if (idx === 0) {
        expect(dot).toHaveAttribute("aria-current", "true");
      } else {
        expect(dot).not.toHaveAttribute("aria-current");
      }
    });
  });

  it("acionar um indicador move o aria-current e pausa a reprodução automática", () => {
    render(<MarketplaceCarousel />);

    fireEvent.click(indicators()[2]);
    expect(indicators()[2]).toHaveAttribute("aria-current", "true");

    act(() => {
      jest.advanceTimersByTime(12000);
    });
    expect(indicators()[2]).toHaveAttribute("aria-current", "true");
  });
});
