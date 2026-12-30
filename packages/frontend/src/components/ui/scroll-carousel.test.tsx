import { fireEvent, render, screen } from "@testing-library/react";

import { ScrollCarousel } from "./scroll-carousel";

function setup(reduce: boolean) {
  window.matchMedia = jest.fn().mockReturnValue({ matches: reduce }) as never;
  const scrollBy = jest.fn();
  Element.prototype.scrollBy = scrollBy;
  render(
    <ScrollCarousel
      label="Lista"
      prevLabel="Ver ofertas anteriores"
      nextLabel="Ver próximas ofertas"
    >
      <li>a</li>
    </ScrollCarousel>
  );
  return scrollBy;
}

describe("ScrollCarousel", () => {
  it("expõe região de carrossel e setas com rótulo", () => {
    setup(false);
    expect(screen.getByRole("region", { name: "Lista" })).toHaveAttribute(
      "aria-roledescription",
      "carrossel"
    );
  });

  it("botões chamam scrollBy suave", () => {
    const scrollBy = setup(false);
    fireEvent.click(screen.getByRole("button", { name: "Ver próximas ofertas" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver ofertas anteriores" }));
    expect(scrollBy).toHaveBeenNthCalledWith(1, expect.objectContaining({ behavior: "smooth" }));
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });

  it("usa auto com prefers-reduced-motion", () => {
    const scrollBy = setup(true);
    fireEvent.click(screen.getByRole("button", { name: "Ver próximas ofertas" }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" }));
  });
});
