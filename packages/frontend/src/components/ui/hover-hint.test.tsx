import { fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { HoverHint } from "./hover-hint";

// jsdom não tem ResizeObserver, usado pelo posicionamento do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe("HoverHint", () => {
  it("mostra a descrição ao focar o controle (mesmo caminho do teclado) e a liga ao botão", async () => {
    renderWithIntl(
      <HoverHint text="Confere o token. Não publica nada.">
        <button type="button">Testar</button>
      </HoverHint>
    );
    const button = screen.getByRole("button", { name: "Testar" });
    fireEvent.focus(button);

    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Confere o token. Não publica nada.");
    expect(button.getAttribute("aria-describedby")).toBe(tip.id);
  });

  it("não mostra nada antes de o controle ser focado ou apontado", () => {
    renderWithIntl(
      <HoverHint text="Descrição">
        <button type="button">Ação</button>
      </HoverHint>
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
