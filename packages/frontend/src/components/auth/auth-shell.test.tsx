import { render, screen } from "@testing-library/react";

import { AuthShell } from "./auth-shell";

describe("AuthShell", () => {
  it("renderiza os filhos dentro de um único main com id e tabIndex -1", () => {
    render(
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
    const { container } = render(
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

  it("o alternador de tema tem nome acessível", async () => {
    render(<AuthShell>x</AuthShell>);
    expect(await screen.findByRole("button", { name: "Tema" })).toBeInTheDocument();
  });
});
