import { fireEvent, render, screen } from "@testing-library/react";

import { SkipLink } from "./skip-link";

// jsdom não prova "Tab e ativar move o foco ao main": isso é verificado no navegador real.
describe("SkipLink", () => {
  function renderPage() {
    return render(
      <>
        <SkipLink>Pular para o conteúdo principal</SkipLink>
        <button>outro</button>
        <main id="conteudo-principal" tabIndex={-1}>
          conteúdo
        </main>
      </>
    );
  }

  it("aponta para #conteudo-principal", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "Pular para o conteúdo principal" })).toHaveAttribute(
      "href",
      "#conteudo-principal"
    );
  });

  it("é o primeiro elemento focalizável quando vem antes do main", () => {
    const { container } = renderPage();
    const focusable = container.querySelectorAll<HTMLElement>(
      "a[href], button, [tabindex]:not([tabindex='-1'])"
    );
    expect(focusable[0]).toBe(screen.getByRole("link"));
  });

  it("fica oculto visualmente sem foco, mas presente na árvore de acessibilidade", () => {
    renderPage();
    const link = screen.getByRole("link");
    expect(link).toHaveClass("sr-only", "focus:not-sr-only");
    expect(link).not.toHaveAttribute("aria-hidden");
    expect(link).toBeVisible(); // sem display:none nem hidden
  });

  it("recebe foco e o alvo é um main focalizável por script", () => {
    renderPage();
    const link = screen.getByRole("link");
    link.focus();
    expect(link).toHaveFocus();
    fireEvent.blur(link);
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
  });
});
