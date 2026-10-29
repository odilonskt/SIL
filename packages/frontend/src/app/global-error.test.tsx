import { render, screen, waitFor } from "@testing-library/react";

import ar from "../../messages/ar.json";
import pt from "../../messages/pt.json";

import GlobalError, { fallbackMessages } from "./global-error";

// Simula falha do carregamento do JSON do idioma (import dinâmico rejeita).
jest.mock("../../messages/ko.json", () => {
  throw new Error("chunk load failed");
});

// Deixa o import dinâmico (resolvido ou rejeitado) terminar antes de afirmar.
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setCookie(value: string) {
  document.cookie = `NEXT_LOCALE=${value}; path=/`;
}

function clearCookie() {
  document.cookie = "NEXT_LOCALE=; path=/; max-age=0";
}

function renderGlobalError(props: { retry?: () => void; reset?: () => void; error?: Error } = {}) {
  const { error = new Error("x"), ...handlers } = props;
  // `<html>` só é válido na raiz do documento.
  return render(<GlobalError error={error} {...handlers} />, { container: document });
}

function mockLanguage(language: string) {
  jest.spyOn(window.navigator, "language", "get").mockReturnValue(language);
}

function mockPrefersDark(matches: boolean) {
  window.matchMedia = jest.fn().mockReturnValue({ matches });
}

describe("app/global-error.tsx", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    clearCookie();
    localStorage.clear();
    document.documentElement.className = "";
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("cookie ar gera lang=ar, dir=rtl e o título de ar.json", async () => {
    setCookie("ar");
    renderGlobalError();

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ar.RouteError.title)
    );
    expect(document.documentElement).toHaveAttribute("lang", "ar");
    expect(document.documentElement).toHaveAttribute("dir", "rtl");
  });

  it("sem cookie e com navigator.language fr-FR usa pt", async () => {
    mockLanguage("fr-FR");
    renderGlobalError();

    await flush();
    expect(document.documentElement).toHaveAttribute("lang", "pt");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pt.RouteError.title);
  });

  it("sem cookie usa o idioma base de navigator.language quando suportado", async () => {
    mockLanguage("ar-EG");
    renderGlobalError();

    await waitFor(() => expect(document.documentElement).toHaveAttribute("lang", "ar"));
  });

  it("falha ao carregar o JSON mantém o texto de reserva e o retry", async () => {
    setCookie("ko");
    const retry = jest.fn();
    renderGlobalError({ retry });

    await flush();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(pt.RouteError.title);
    screen.getByRole("button", { name: pt.RouteError.retry }).click();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("chama retry exatamente uma vez e não chama reset ao acionar o botão", async () => {
    const retry = jest.fn();
    const reset = jest.fn();
    renderGlobalError({ retry, reset });

    await flush();
    screen.getByRole("button").click(); // único botão; o idioma (en no jsdom) não importa aqui

    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it("sem retry, cai em reset exatamente uma vez", async () => {
    const reset = jest.fn();
    renderGlobalError({ reset });

    await flush();
    screen.getByRole("button").click();

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("texto de reserva é igual a RouteError de pt.json", () => {
    expect(fallbackMessages).toEqual({
      title: pt.RouteError.title,
      description: pt.RouteError.description,
      retry: pt.RouteError.retry,
      home: pt.RouteError.home,
      dashboard: pt.RouteError.dashboard,
    });
  });

  it("prefers-color-scheme dark põe a classe dark no html", async () => {
    mockPrefersDark(true);
    renderGlobalError();

    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  });

  it("tema light salvo no localStorage vence o prefers-color-scheme", async () => {
    mockPrefersDark(true);
    localStorage.setItem("theme", "light");
    renderGlobalError();

    await flush();
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("message, digest e stack nunca aparecem no DOM", async () => {
    const error = Object.assign(new Error("SELECT * FROM users falhou"), {
      digest: "digest-xyz",
    });
    error.stack = "Error: SELECT * FROM users falhou | at stack-frame-unico";
    renderGlobalError({ error, retry: jest.fn() });

    await flush();
    for (const leaked of ["SELECT * FROM users falhou", "digest-xyz", "stack-frame-unico"]) {
      expect(document.body).not.toHaveTextContent(leaked);
    }
  });
});
