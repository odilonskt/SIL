import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import ErrorPage from "./error";

describe("error.tsx", () => {
  it("mostra o texto genérico e o botão chama retry", () => {
    const retry = jest.fn();
    renderWithIntl(<ErrorPage retry={retry} />);

    expect(screen.getByRole("heading", { name: "Algo falhou do nosso lado" })).toBeInTheDocument();
    // Anunciado por leitor de tela assim que a tela de erro aparece.
    expect(screen.getByRole("alert")).toHaveTextContent("Algo falhou do nosso lado");
    expect(screen.getByText("Erro 500")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("nunca renderiza a mensagem do erro, nem se ela vier como prop", () => {
    const props = { retry: jest.fn(), error: new Error("segredo: SELECT * FROM users") };
    const { container } = renderWithIntl(<ErrorPage {...props} />);

    expect(container).not.toHaveTextContent("segredo");
    expect(container).not.toHaveTextContent("SELECT");
  });
});
