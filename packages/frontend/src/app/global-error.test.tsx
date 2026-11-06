import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import en from "../../messages/en.json";

import GlobalError from "./global-error";

describe("global-error.tsx", () => {
  it("mostra texto genérico em região de alerta, o botão chama retry e o erro não vaza", () => {
    const retry = jest.fn();
    const props = { retry, error: new Error("segredo: SELECT * FROM users") };
    const { container } = render(<GlobalError {...props} />, {
      container: document.documentElement,
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Algo deu errado");
    expect(container).not.toHaveTextContent("segredo");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("traduz pelo cookie de idioma", async () => {
    document.cookie = "NEXT_LOCALE=en";
    render(<GlobalError retry={jest.fn()} />, { container: document.documentElement });

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(en.States.errorTitle));
    document.cookie = "NEXT_LOCALE=; max-age=0";
  });
});
