import { fireEvent, render, screen } from "@testing-library/react";

import { LoadError } from "./load-error";

describe("LoadError", () => {
  it("mostra a mensagem em role=alert e chama onRetry", () => {
    const onRetry = jest.fn();
    render(<LoadError message="Não foi possível carregar." onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar.");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("retryLabel troca o texto do botão", () => {
    render(<LoadError message="Failed." onRetry={jest.fn()} retryLabel="Try again" />);

    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("desabilita o botão com isRetrying", () => {
    render(<LoadError message="Falhou." onRetry={jest.fn()} isRetrying />);

    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeDisabled();
  });

  it("só aceita a mensagem como string, nunca como Error", () => {
    // @ts-expect-error message é string: um Error não pode ser repassado à tela
    const element = <LoadError message={new Error("interno")} onRetry={jest.fn()} />;
    expect(element).toBeDefined();
  });
});
