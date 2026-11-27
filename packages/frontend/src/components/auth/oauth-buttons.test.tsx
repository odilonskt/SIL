import { render, screen } from "@testing-library/react";

import { OAuthButtons } from "./oauth-buttons";

describe("OAuthButtons", () => {
  it("layout padrão: grade de 3 colunas (Cadastro) com os nomes dos provedores", () => {
    const { container } = render(<OAuthButtons />);

    expect(container.firstElementChild).toHaveClass("grid-cols-3");
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Google" })).toHaveAttribute(
      "href",
      expect.stringContaining("google")
    );
  });

  it("layout stacked: uma coluna e 'Continuar com <provedor>'", () => {
    const { container } = render(<OAuthButtons layout="stacked" />);

    expect(container.firstElementChild).not.toHaveClass("grid-cols-3");
    expect(screen.getByRole("link", { name: "Continuar com Google" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continuar com Microsoft" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continuar com Meta" })).toBeInTheDocument();
  });

  it("disabled remove o href e marca aria-disabled", () => {
    render(<OAuthButtons layout="stacked" disabled />);

    // Sem href o <a> perde o papel de link: não é navegável nem anunciado como tal.
    const link = screen.getByText("Continuar com Google").closest("a") as HTMLElement;
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("aria-disabled", "true");
  });
});
