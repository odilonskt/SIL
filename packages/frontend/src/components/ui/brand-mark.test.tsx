import { fireEvent, render } from "@testing-library/react";

import { BrandMark } from "./brand-mark";

describe("BrandMark", () => {
  it("com arquivo: imagem decorativa de tamanho fixo", () => {
    const { container } = render(
      <BrandMark name="Amazon" src="/logos/marketplaces/amazon.svg" size={24} />
    );
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("width", "24");
    expect(img).toHaveAttribute("height", "24");
  });

  it("sem arquivo ou com imagem quebrada: mostra a inicial", () => {
    const { container, rerender } = render(<BrandMark name="telegram" />);
    expect(container).toHaveTextContent("T");
    expect(container.querySelector("img")).toBeNull();

    rerender(<BrandMark name="Kabum" src="/logos/marketplaces/x.svg" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container).toHaveTextContent("K");
    expect(container.querySelector("img")).toBeNull();
  });
});
