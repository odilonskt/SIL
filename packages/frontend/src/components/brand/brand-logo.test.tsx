import { render, screen } from "@testing-library/react";

import { BrandLogo } from "./brand-logo";

describe("BrandLogo", () => {
  it("horizontal: nome único em HTML e símbolo aria-hidden", () => {
    const { container } = render(<BrandLogo label="Marca" />);
    expect(screen.getAllByText("Marca")).toHaveLength(1);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("icon com label: um único img com o nome acessível", () => {
    render(<BrandLogo variant="icon" label="Marca" />);
    expect(screen.getByRole("img", { name: "Marca" })).toBeInTheDocument();
    expect(screen.queryByText("Marca")).toBeNull();
  });

  it("icon sem label: decorativo", () => {
    const { container } = render(<BrandLogo variant="icon" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("não usa cor literal e dá id próprio à máscara em cada instância", () => {
    const { container } = render(
      <>
        <BrandLogo />
        <BrandLogo />
      </>
    );
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    const ids = Array.from(container.querySelectorAll("mask")).map((m) => m.id);
    expect(new Set(ids).size).toBe(2);
  });
});
