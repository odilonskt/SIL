import { render, screen } from "@testing-library/react";

import { ChannelLogo, MarketplaceLogo } from "./platform-logo";

describe("MarketplaceLogo e ChannelLogo", () => {
  it("logo sozinho: anunciado com o nome da loja", () => {
    const { container } = render(<MarketplaceLogo marketplace="AMAZON" size={16} />);
    expect(screen.getByRole("img", { name: "Amazon" })).toBeInTheDocument();
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "/logos/marketplaces/amazon.svg");
    expect(img).toHaveAttribute("width", "16");
    expect(img).toHaveAttribute("height", "16");
  });

  it("com o nome ao lado: logo decorativo, o nome é o texto", () => {
    const { container } = render(<ChannelLogo platform="TELEGRAM" withName />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(container).toHaveTextContent("Telegram");
  });

  it("sem arquivo: inicial no lugar, nunca imagem quebrada", () => {
    const { container } = render(<MarketplaceLogo marketplace="SHOPEE" />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Shopee" })).toHaveTextContent("S");
  });

  it("valor desconhecido da API: usa o próprio valor como nome", () => {
    render(<ChannelLogo platform="CANAL_NOVO" />);
    expect(screen.getByRole("img", { name: "CANAL_NOVO" })).toHaveTextContent("C");
  });

  it("muted: versão monocromática para item desabilitado", () => {
    render(<MarketplaceLogo marketplace="AMAZON" muted />);
    expect(screen.getByRole("img", { name: "Amazon" })).toHaveClass("grayscale");
  });
});
