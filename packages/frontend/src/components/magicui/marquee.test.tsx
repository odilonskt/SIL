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

describe("Marquee pausa", () => {
  it("pauseOnHover pausa também no foco", () => {
    const { container } = render(
      <Marquee pauseOnHover>
        <span>item</span>
      </Marquee>
    );
    const first = (container.firstChild as HTMLElement).children[0] as HTMLElement;
    expect(first.className).toContain("group-hover:[animation-play-state:paused]");
    expect(first.className).toContain("group-focus-within:[animation-play-state:paused]");
  });

  it("copias duplicadas ficam inertes", () => {
    const { container } = render(
      <Marquee repeat={2}>
        <button>x</button>
      </Marquee>
    );
    const copies = (container.firstChild as HTMLElement).children;
    expect(copies[0]).not.toHaveAttribute("inert");
    expect(copies[1]).toHaveAttribute("inert");
  });

  it("inertCopies={false} tira só o inert: as cópias seguem aria-hidden", () => {
    const { container } = render(
      <Marquee repeat={3} inertCopies={false}>
        <span>item</span>
      </Marquee>
    );
    const copies = Array.from((container.firstChild as HTMLElement).children);
    for (const copy of copies) {
      expect(copy).not.toHaveAttribute("inert");
    }
    for (const copy of copies.slice(1)) {
      expect(copy).toHaveAttribute("aria-hidden", "true");
    }
    expect(copies[0]).not.toHaveAttribute("aria-hidden");
  });
});
