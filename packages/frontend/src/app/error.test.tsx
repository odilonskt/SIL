import { fireEvent, screen } from "@testing-library/react";

import { locales } from "@/i18n/config";
import { renderWithIntl } from "@/test-utils/intl";

import RouteError from "./error";

describe("app/error.tsx", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("não exibe a mensagem do erro", async () => {
    const error = Object.assign(new Error("SELECT * FROM users falhou"), { digest: "abc123" });
    const { container } = await renderWithIntl(<RouteError error={error} reset={jest.fn()} />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Algo deu errado");
    expect(container).not.toHaveTextContent("SELECT * FROM users falhou");
    expect(container).not.toHaveTextContent("abc123");
  });

  it.each(locales)("mostra o título de RouteError em %s, não a chave crua", async (locale) => {
    const { messages } = await renderWithIntl(
      <RouteError error={new Error("x")} reset={jest.fn()} />,
      locale
    );

    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent(messages.RouteError.title);
    expect(title).not.toHaveTextContent("RouteError.title");
  });

  it("chama retry exatamente uma vez e não chama reset ao acionar o botão", async () => {
    const retry = jest.fn();
    const reset = jest.fn();
    await renderWithIntl(<RouteError error={new Error("x")} retry={retry} reset={reset} />);

    const button = screen.getByRole("button", { name: "Tentar novamente" });
    // Botão nativo: Enter/Espaço disparam click no navegador; o jsdom não simula isso.
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);

    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it("sem retry, cai em reset exatamente uma vez", async () => {
    const reset = jest.fn();
    await renderWithIntl(<RouteError error={new Error("x")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("message, digest e stack nunca aparecem no DOM", async () => {
    const error = Object.assign(new Error("segredo-na-mensagem"), { digest: "digest-xyz" });
    error.stack = "Error: segredo-na-mensagem | at stack-frame-unico";
    const { container } = await renderWithIntl(<RouteError error={error} retry={jest.fn()} />);

    for (const leaked of ["segredo-na-mensagem", "digest-xyz", "stack-frame-unico"]) {
      expect(container).not.toHaveTextContent(leaked);
    }
  });

  it("tem um único role=alert com título e descrição", async () => {
    await renderWithIntl(<RouteError error={new Error("x")} reset={jest.fn()} />);

    const alert = screen.getByRole("alert");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(alert).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(alert).toHaveTextContent(/Não foi possível exibir esta tela/);
  });

  it("ordem de foco: tentar de novo, início, painel, sem tabindex que prenda o foco", async () => {
    const { container } = await renderWithIntl(
      <RouteError error={new Error("x")} reset={jest.fn()} />
    );

    const focusables = Array.from(container.querySelectorAll<HTMLElement>("button, a[href]"));
    expect(focusables.map((el) => el.textContent)).toEqual([
      "Tentar novamente",
      "Ir para o início",
      "Ir para o painel",
    ]);
    expect(focusables[1]).toHaveAttribute("href", "/");
    expect(focusables[2]).toHaveAttribute("href", "/dashboard");
    expect(container.querySelector("[tabindex]")).toBeNull();
  });
});
