import { render } from "@testing-library/react";

import { Marquee } from "./marquee";

describe("Marquee", () => {
  it("copias aria-hidden e ocultas em movimento reduzido; a primeira quebra linha", () => {
    const { container } = render(
      <Marquee repeat={3}>
        <span>item</span>
      </Marquee>
    );
    const copies = Array.from((container.firstChild as HTMLElement).children) as HTMLElement[];
    expect(copies).toHaveLength(3);
    expect(copies[0]).not.toHaveAttribute("aria-hidden");
    expect(copies[0].className).toContain("motion-reduce:flex-wrap");
    expect(copies[0].className).not.toContain("motion-reduce:hidden");
    for (const copy of copies.slice(1)) {
      expect(copy).toHaveAttribute("aria-hidden", "true");
      expect(copy.className).toContain("motion-reduce:hidden");
    }
  });
});
