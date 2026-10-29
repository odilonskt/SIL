import { render } from "@testing-library/react";

import { BlurFade } from "./blur-fade";

beforeAll(() => {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
  }));
  window.IntersectionObserver = jest.fn().mockImplementation(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  }));
});

describe("BlurFade com movimento reduzido", () => {
  it("mostra o conteúdo sem opacity 0 nem blur", () => {
    const { getByText } = render(<BlurFade inView>texto</BlurFade>);
    const style = getByText("texto").getAttribute("style") ?? "";
    expect(style).not.toMatch(/opacity:\s*0\b/);
    expect(style).not.toMatch(/blur/);
  });

  it("sem inView não renderiza o filho com opacity 0 no primeiro quadro", () => {
    const { getByText } = render(<BlurFade inView={false}>texto</BlurFade>);
    expect(getByText("texto").getAttribute("style") ?? "").not.toMatch(/opacity:\s*0\b/);
  });
});
