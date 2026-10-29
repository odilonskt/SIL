import { render } from "@testing-library/react";

import { Badge } from "./badge";
import { Card } from "./card";
import { Skeleton } from "./skeleton";

describe("raio e borda do núcleo", () => {
  it("Card: raio moderado, borda de 1 px e no máximo shadow-sm", () => {
    const { container } = render(<Card />);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain("rounded-xl");
    expect(cls).not.toContain("rounded-2xl");
    expect(cls).toMatch(/\bborder\b/);
    expect(cls).not.toMatch(/shadow-(md|lg|xl|2xl)/);
  });

  it("Badge: pílula permitida, sem sombra", () => {
    const { container } = render(<Badge>ok</Badge>);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain("rounded-full");
    expect(cls).not.toMatch(/\bshadow\b/);
  });

  it("Skeleton: raio médio dos tokens", () => {
    const { container } = render(<Skeleton />);
    expect((container.firstChild as HTMLElement).className).toContain("rounded-md");
  });
});
