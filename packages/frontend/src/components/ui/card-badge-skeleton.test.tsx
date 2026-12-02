import { render } from "@testing-library/react";

import { Alert } from "./alert";
import { Badge } from "./badge";
import { Card } from "./card";
import { Skeleton } from "./skeleton";

describe("raio e borda do núcleo", () => {
  it("Card: raio do design system (rounded-card), borda de 1 px e sem sombra", () => {
    const { container } = render(<Card />);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain("rounded-card");
    expect(cls).not.toContain("rounded-2xl");
    expect(cls).not.toMatch(/shadow/);
    expect(cls).toMatch(/\bborder\b/);
  });

  it("Badge: pílula permitida, sem sombra", () => {
    const { container } = render(<Badge>ok</Badge>);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain("rounded-full");
    expect(cls).not.toMatch(/\bshadow\b/);
  });

  it.each(["success", "warning"] as const)("Badge e Alert aceitam a variante %s via token", (v) => {
    const badge = render(<Badge variant={v}>ok</Badge>).container.firstChild as HTMLElement;
    expect(badge.className).toContain(`bg-${v}`);
    const alert = render(<Alert variant={v}>ok</Alert>).container.firstChild as HTMLElement;
    expect(alert.className).toContain(`border-${v}/50`);
  });

  it("Skeleton: raio médio dos tokens", () => {
    const { container } = render(<Skeleton />);
    expect((container.firstChild as HTMLElement).className).toContain("rounded-md");
  });
});

describe("interactiveCard", () => {
  it("responde ao hover e ao foco do teclado, e para com movimento reduzido", () => {
    const { container } = render(<Card interactive />);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain("hover:-translate-y-0.5");
    expect(cls).toContain("focus-within:-translate-y-0.5");
    expect(cls).toContain("motion-reduce:transition-none");
    expect(cls).not.toMatch(/shadow/);
  });
});
