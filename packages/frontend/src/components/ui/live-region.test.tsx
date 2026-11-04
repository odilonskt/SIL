import { render, screen } from "@testing-library/react";

import { LiveRegion } from "./live-region";

describe("LiveRegion", () => {
  it("renderiza role=status, polite e atomic, mesmo vazio (presente antes da mudança)", () => {
    render(<LiveRegion />);
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toBeEmptyDOMElement();
  });

  it("mantém o mesmo elemento ao mudar a mensagem", () => {
    const { rerender } = render(<LiveRegion>Carregando...</LiveRegion>);
    const region = screen.getByRole("status");
    rerender(<LiveRegion>3 resultados</LiveRegion>);
    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent("3 resultados");
  });

  it("é visualmente oculto por padrão e visível com visible", () => {
    const { rerender } = render(<LiveRegion>x</LiveRegion>);
    expect(screen.getByRole("status")).toHaveClass("sr-only");
    rerender(<LiveRegion visible>x</LiveRegion>);
    expect(screen.getByRole("status")).not.toHaveClass("sr-only");
  });
});
