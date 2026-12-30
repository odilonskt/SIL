import { act, fireEvent, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

import { useMotionPreferences } from "@/lib/motion";
import { renderWithIntl } from "@/test-utils/intl";

import pt from "../../../messages/pt.json";

import { OfferStack } from "./offer-stack";

jest.mock("@/lib/motion", () => ({
  useMotionPreferences: jest.fn(() => ({ prefersReducedMotion: false })),
}));

const items = ["a", "b", "c"].map((id) => ({ id, node: <button type="button">card {id}</button> }));

function stack(locale: "pt" | "en" | "ar" = "pt") {
  return renderWithIntl(
    <OfferStack
      items={items}
      label="Ofertas"
      prevLabel="Anterior"
      nextLabel="Próxima"
      pauseLabel="Pausar movimento"
    />,
    locale
  );
}

const lis = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("ul > li")];
const front = (c: HTMLElement) => lis(c).find((li) => li.dataset.front === "true")!;

describe("OfferStack", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    (useMotionPreferences as jest.Mock).mockReturnValue({ prefersReducedMotion: false });
  });

  it("só o card da frente é acessível; os de trás ficam aria-hidden e inert", () => {
    const { container } = stack();
    const all = lis(container);
    expect(all).toHaveLength(3);
    expect(front(container)).toHaveAttribute("aria-hidden", "false");
    expect(front(container)).not.toHaveAttribute("inert");
    const back = all.filter((li) => li.dataset.front === "false");
    expect(back).toHaveLength(2);
    back.forEach((li) => {
      expect(li).toHaveAttribute("aria-hidden", "true");
      expect(li).toHaveAttribute("inert");
    });
    expect(screen.getAllByRole("button", { name: /card/ })).toHaveLength(1);
  });

  it("posiciona frente, meio e fundo com as transformações definidas", () => {
    const { container } = stack();
    const [a, b, c] = lis(container);
    expect(a.style.transform).toBe("translate3d(0px, 0px, 0) rotate(0deg) scale(1)");
    expect(a.style.zIndex).toBe("3");
    expect(b.style.transform).toBe("translate3d(14px, 16px, 0) rotate(2.5deg) scale(0.95)");
    expect(b.style.opacity).toBe("0.7");
    expect(c.style.transform).toBe("translate3d(28px, 32px, 0) rotate(5deg) scale(0.9)");
    expect(c.style.opacity).toBe("0.4");
    expect(a.style.transition).toContain("700ms");
  });

  it("cicla sozinho a cada 4,5 s por todas as ofertas", () => {
    const { container } = stack();
    expect(front(container)).toHaveTextContent("card a");
    act(() => {
      jest.advanceTimersByTime(4500);
    });
    expect(front(container)).toHaveTextContent("card b");
    act(() => {
      jest.advanceTimersByTime(4500);
    });
    expect(front(container)).toHaveTextContent("card c");
    act(() => {
      jest.advanceTimersByTime(4500);
    });
    expect(front(container)).toHaveTextContent("card a");
  });

  it("o botão pausa e retoma com aria-pressed", () => {
    const { container } = stack();
    const btn = screen.getByRole("button", { name: "Pausar movimento" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-pressed", "true");
    act(() => {
      jest.advanceTimersByTime(20000);
    });
    expect(front(container)).toHaveTextContent("card a");
    fireEvent.click(btn);
    act(() => {
      jest.advanceTimersByTime(4500);
    });
    expect(front(container)).toHaveTextContent("card b");
  });

  it("pausa em hover e em foco", () => {
    const { container } = stack();
    const region = screen.getByRole("region", { name: "Ofertas" });
    fireEvent.mouseEnter(region);
    act(() => {
      jest.advanceTimersByTime(9000);
    });
    expect(front(container)).toHaveTextContent("card a");
    fireEvent.mouseLeave(region);
    fireEvent.focus(screen.getByRole("button", { name: "Anterior" }));
    act(() => {
      jest.advanceTimersByTime(9000);
    });
    expect(front(container)).toHaveTextContent("card a");
    fireEvent.blur(screen.getByRole("button", { name: "Anterior" }), {
      relatedTarget: document.body,
    });
    act(() => {
      jest.advanceTimersByTime(4500);
    });
    expect(front(container)).toHaveTextContent("card b");
  });

  it("anterior e próximo navegam à mão", () => {
    const { container } = stack();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(front(container)).toHaveTextContent("card b");
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    expect(front(container)).toHaveTextContent("card c");
  });

  it("com movimento reduzido não avança sozinha, não anima e esconde a pausa", () => {
    (useMotionPreferences as jest.Mock).mockReturnValue({ prefersReducedMotion: true });
    const { container } = stack();
    act(() => {
      jest.advanceTimersByTime(20000);
    });
    expect(front(container)).toHaveTextContent("card a");
    expect(lis(container)[0].style.transition).toBe("none");
    expect(screen.queryByRole("button", { name: "Pausar movimento" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(front(container)).toHaveTextContent("card b");
  });

  // #299: o servidor renderiza "sem preferência"; o cliente já conhece a real no 1º render. O 1º render do
  // cliente não pode usá-la, senão a hidratação diverge; ela entra logo depois, ao montar.
  it("hidrata sem divergência com movimento reduzido e só então para", () => {
    const ui = (
      <NextIntlClientProvider locale="pt" messages={pt}>
        <OfferStack
          items={items}
          label="Ofertas"
          prevLabel="Anterior"
          nextLabel="Próxima"
          pauseLabel="Pausar movimento"
        />
      </NextIntlClientProvider>
    );
    const html = renderToString(ui);
    expect(html).toContain('data-state="running"');
    expect(html).toContain('aria-live="off"');

    (useMotionPreferences as jest.Mock).mockReturnValue({ prefersReducedMotion: true });
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const recoverable = jest.fn();
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    let root!: ReturnType<typeof hydrateRoot>;
    act(() => {
      root = hydrateRoot(container, ui, { onRecoverableError: recoverable });
    });

    expect(recoverable).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.querySelector("[data-state]")).toHaveAttribute("data-state", "stopped");
    expect(container.querySelector("ul")).toHaveAttribute("aria-live", "polite");

    consoleError.mockRestore();
    act(() => root.unmount());
    container.remove();
  });

  it("em RTL espelha o deslocamento e a rotação", () => {
    const { container } = stack("ar");
    const [, b, c] = lis(container);
    expect(b.style.transform).toBe("translate3d(-14px, 16px, 0) rotate(-2.5deg) scale(0.95)");
    expect(c.style.transform).toBe("translate3d(-28px, 32px, 0) rotate(-5deg) scale(0.9)");
  });
});
