import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { AuthShell } from "./auth-shell";

describe("AuthShell", () => {
  it("renderiza os filhos dentro de um único main com id e tabIndex -1", () => {
    renderWithIntl(
      <AuthShell>
        <p>formulário</p>
      </AuthShell>
    );
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("id", "conteudo-principal");
    expect(mains[0]).toHaveAttribute("tabindex", "-1");
    expect(mains[0]).toHaveClass("focus:outline-none");
    expect(mains[0]).toContainElement(screen.getByText("formulário"));
  });

  it("tem o skip link como primeiro focalizável, antes do main", () => {
    const { container } = renderWithIntl(
      <AuthShell>
        <input aria-label="e-mail" />
      </AuthShell>
    );
    const first = container.querySelector<HTMLElement>(
      "a[href], button, input, [tabindex]:not([tabindex='-1'])"
    );
    const skip = screen.getByRole("link", { name: "Pular para o conteúdo principal" });
    expect(first).toBe(skip);
    expect(skip).toHaveAttribute("href", "#conteudo-principal");
    expect(
      skip.compareDocumentPosition(screen.getByRole("main")) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("mostra a logo como link para a Home", () => {
    renderWithIntl(<AuthShell>x</AuthShell>);
    expect(screen.getByRole("link", { name: "SIL" })).toHaveAttribute("href", "/");
  });

  it("hideBrand não renderiza a marca do canto e mantém o resto da casca", () => {
    renderWithIntl(<AuthShell hideBrand>x</AuthShell>);
    expect(screen.queryByRole("link", { name: "SIL" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "Pular para o conteúdo principal" })
    ).toBeInTheDocument();
  });

  it("o alternador de tema tem nome acessível", async () => {
    renderWithIntl(<AuthShell>x</AuthShell>);
    expect(await screen.findByRole("button", { name: "Tema" })).toBeInTheDocument();
  });

  it("em en o skip link usa Nav.skipToContent e aponta para o main", () => {
    renderWithIntl(<AuthShell>x</AuthShell>, "en");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#conteudo-principal"
    );
  });
});
