import { act, render, screen } from "@testing-library/react";

import { StickyCta } from "./sticky-cta";

const scrollTo = (y: number) => {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
};

describe("StickyCta", () => {
  it("só aparece depois de rolar além do hero e leva ao cadastro", () => {
    scrollTo(0);
    render(<StickyCta label="Começar grátis" />);
    expect(screen.queryByRole("link", { name: /Começar grátis/ })).toBeNull();

    scrollTo(900);
    expect(screen.getByRole("link", { name: /Começar grátis/ }).getAttribute("href")).toBe(
      "/register"
    );

    scrollTo(10);
    expect(screen.queryByRole("link", { name: /Começar grátis/ })).toBeNull();
  });
});
