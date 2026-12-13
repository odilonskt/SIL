import { render } from "@testing-library/react";

import { ChartStyle, type ChartConfig } from "./chart";

describe("ChartStyle", () => {
  it("gera só variáveis --color-* a partir das cores do config, nos temas claro e escuro", () => {
    const config: ChartConfig = {
      clicks: { label: "Cliques", color: "hsl(var(--primary))" },
      sales: { label: "Vendas", theme: { light: "#16a34a", dark: "#4ade80" } },
    };
    const { container } = render(<ChartStyle id="chart-teste" config={config} />);
    const css = container.querySelector("style")?.textContent ?? "";

    expect(css).toContain(" [data-chart=chart-teste] {");
    expect(css).toContain(".dark [data-chart=chart-teste] {");
    expect(css).toContain("--color-clicks: hsl(var(--primary));");
    expect(css).toContain("--color-sales: #16a34a;");
    expect(css).toContain("--color-sales: #4ade80;");
    // Rótulos são para a legenda e o tooltip; nunca entram no CSS injetado.
    expect(css).not.toContain("Cliques");
    expect(css).not.toContain("Vendas");
  });

  it("não injeta nada quando nenhuma série tem cor", () => {
    const { container } = render(<ChartStyle id="x" config={{ clicks: { label: "Cliques" } }} />);
    expect(container.querySelector("style")).toBeNull();
  });
});
