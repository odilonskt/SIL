import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { ConnectionsSection } from "./connections-section";
import type { SocialConnection } from "./types";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

// jsdom não tem estes recursos, usados pelo DropdownMenu do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const mockedApi = api as unknown as Record<"post" | "put" | "delete", jest.Mock>;
const connection: SocialConnection = {
  id: "c1",
  platform: "TELEGRAM",
  label: "Canal A",
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
};

function openMenu() {
  const onChanged = jest.fn();
  renderWithIntl(<ConnectionsSection connections={[connection]} onChanged={onChanged} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Ações de Canal A" }), { key: "Enter" });
  return { onChanged };
}

describe("ConnectionsSection menu de ações", () => {
  beforeEach(() => jest.clearAllMocks());

  it("Testar chama a rota de teste e mostra o resultado", async () => {
    mockedApi.post.mockResolvedValue({ data: { ok: true, message: "Mensagem enviada" } });
    openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Testar" }));

    expect(mockedApi.post).toHaveBeenCalledWith("/automation/bots/c1/test");
    expect(await screen.findByText("Mensagem enviada")).toBeInTheDocument();
  });

  it("Pausar alterna o canal", async () => {
    mockedApi.put.mockResolvedValue({ data: {} });
    const { onChanged } = openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Pausar" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockedApi.put).toHaveBeenCalledWith("/automation/connections/c1", { isActive: false });
  });

  it("Desconectar abre a confirmação e só apaga depois de confirmar", async () => {
    mockedApi.delete.mockResolvedValue({ data: {} });
    const { onChanged } = openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Desconectar" }));
    expect(mockedApi.delete).not.toHaveBeenCalled();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockedApi.delete).toHaveBeenCalledWith("/automation/connections/c1");
  });
});
