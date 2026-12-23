import { readFileSync } from "fs";
import { join } from "path";

import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

import { locales, type Locale } from "@/i18n/config";

import GlobalError from "./global-error";
import { globalErrorMessages } from "./global-error-messages";
import { GlobalErrorDocument, GlobalErrorScreen } from "./global-error-screen";
import { detectDark, detectLocale, useGlobalErrorEnvironment } from "./global-error-support";

const messagesDir = join(__dirname, "..", "..", "messages");

function states(locale: Locale) {
  const messages = JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), "utf-8")) as {
    States: {
      errorTitle: string;
      errorDescription: string;
      retry: string;
      status: { label: string; homeShort: string; help: string };
    };
  };
  return messages.States;
}

describe("global-error: textos", () => {
  it.each(locales)("%s: idêntico a States do messages JSON", (locale) => {
    const { errorTitle, errorDescription, retry, status } = states(locale);

    expect(globalErrorMessages[locale]).toEqual({
      label: status.label.replace("{code}", "500"),
      title: errorTitle,
      description: errorDescription,
      retry,
      home: status.homeShort,
      help: status.help,
    });
  });
});

describe("detectLocale", () => {
  it.each<[string, string[], Locale]>([
    ["NEXT_LOCALE=ar", ["en-US"], "ar"],
    ["a=1; NEXT_LOCALE=es; b=2", [], "es"],
    ["NEXT_LOCALE=xx", ["ja-JP", "en"], "ja"],
    ["", ["EN-us"], "en"],
    ["", ["fr-FR", "ko"], "ko"],
    ["", ["fr-FR"], "pt"],
    ["", [], "pt"],
  ])("cookie %j e idiomas %j -> %s", (cookie, languages, expected) => {
    expect(detectLocale(cookie, languages)).toBe(expected);
  });
});

describe("detectDark", () => {
  it.each<[string | null, boolean, boolean]>([
    ["dark", false, true],
    ["light", true, false],
    ["system", true, true],
    ["system", false, false],
    [null, true, true],
    [null, false, false],
  ])("tema salvo %j, sistema escuro=%s -> escuro=%s", (stored, system, expected) => {
    expect(detectDark(stored, system)).toBe(expected);
  });
});

describe("useGlobalErrorEnvironment", () => {
  // O jsdom não implementa `matchMedia`: define o mock e, no fim, remove a propriedade (volta ao estado original).
  function mockSystemDark(matches: boolean): void {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: jest.fn().mockReturnValue({ matches }),
    });
  }

  afterEach(() => {
    document.cookie = "NEXT_LOCALE=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    window.localStorage.clear();
    Reflect.deleteProperty(window, "matchMedia");
    jest.restoreAllMocks();
  });

  it("lê o idioma do cookie e o tema salvo", () => {
    document.cookie = "NEXT_LOCALE=ar; path=/";
    window.localStorage.setItem("theme", "dark");
    mockSystemDark(false);

    const { result } = renderHook(() => useGlobalErrorEnvironment());

    expect(result.current).toEqual({ locale: "ar", dark: true });
  });

  it("sem cookie nem tema salvo usa o idioma do navegador e o tema do sistema", () => {
    mockSystemDark(true);
    jest.spyOn(window.navigator, "languages", "get").mockReturnValue(["es-AR"]);

    const { result } = renderHook(() => useGlobalErrorEnvironment());

    expect(result.current).toEqual({ locale: "es", dark: true });
  });

  it("com o armazenamento bloqueado cai no tema do sistema, sem lançar", () => {
    mockSystemDark(false);
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    const { result } = renderHook(() => useGlobalErrorEnvironment());

    expect(result.current.dark).toBe(false);
  });
});

describe("GlobalErrorScreen", () => {
  it("anuncia o erro em role=alert e o botão chama retry", () => {
    const retry = jest.fn();
    render(<GlobalErrorScreen messages={globalErrorMessages.en} retry={retry} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Something failed on our side");
    expect(alert).toHaveTextContent("It's not something you did. Try again in a moment.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("o botão é alcançável pelo teclado", () => {
    render(<GlobalErrorScreen messages={globalErrorMessages.pt} retry={jest.fn()} />);

    const button = screen.getByRole("button", { name: "Tentar de novo" });
    button.focus();

    expect(button).toHaveFocus();
  });
});

describe("GlobalErrorDocument", () => {
  it("define idioma, direção e tema no <html>", () => {
    const html = renderToStaticMarkup(<GlobalErrorDocument locale="ar" dark retry={jest.fn()} />);

    expect(html).toContain('<html lang="ar" dir="rtl" class="dark">');
    expect(html).toContain(globalErrorMessages.ar.title);
  });

  it("no claro e em português não põe a classe dark", () => {
    const html = renderToStaticMarkup(
      <GlobalErrorDocument locale="pt" dark={false} retry={jest.fn()} />
    );

    expect(html).toContain('<html lang="pt" dir="ltr">');
  });
});

describe("GlobalError", () => {
  it("renderiza no idioma padrão do servidor e nunca exibe a mensagem do erro", () => {
    const props = { retry: jest.fn(), error: new Error("segredo: SELECT * FROM users") };
    const html = renderToStaticMarkup(<GlobalError {...props} />);

    expect(html).toContain('<html lang="pt" dir="ltr">');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Algo falhou do nosso lado");
    expect(html).not.toContain("segredo");
    expect(html).not.toContain("SELECT");
  });
});
