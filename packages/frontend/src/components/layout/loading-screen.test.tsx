import { act, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { LoadingScreen } from "./loading-screen";

describe("LoadingScreen", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("anuncia 'Carregando' uma vez e esconde barra e etapas do leitor de tela", () => {
    renderWithIntl(<LoadingScreen />);

    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getAllByText("Carregando...")).toHaveLength(1);
    expect(screen.getByText("Buscando as melhores ofertas…").closest("[aria-hidden]")).toBeTruthy();
  });

  it("avança as etapas com o tempo e nunca chega ao fim sozinha", () => {
    renderWithIntl(<LoadingScreen />);

    act(() => {
      jest.advanceTimersByTime(60_000);
    });

    expect(screen.getByText("Quase pronto…")).toBeTruthy();
    const fill = document.querySelector<HTMLElement>("[style*='width']");
    expect(parseFloat(fill?.style.width ?? "100")).toBeLessThan(93);
  });
});
