import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { zapiApi } from "./zapi-api";
import { ZapiMessagesPage } from "./zapi-messages-page";

jest.mock("./zapi-api", () => ({
  zapiApi: {
    listConnections: jest.fn(),
    listMessages: jest.fn(),
    sendMessage: jest.fn(),
  },
}));

const CONNECTIONS = [
  { id: "g1", label: "Achadinhos", isActive: true, createdAt: "2026-12-01T10:00:00Z" },
  { id: "g2", label: "Ofertas Tech", isActive: true, createdAt: "2026-12-01T10:00:00Z" },
  { id: "g3", label: "Parado", isActive: false, createdAt: "2026-12-01T10:00:00Z" },
];

describe("ZapiMessagesPage", () => {
  beforeEach(() => {
    jest.mocked(zapiApi.listConnections).mockResolvedValue(CONNECTIONS);
    jest.mocked(zapiApi.listMessages).mockResolvedValue([]);
    jest.mocked(zapiApi.sendMessage).mockResolvedValue({ id: "p1" });
  });

  it("não deixa marcar grupo pausado e envia só para os marcados, depois de confirmar", async () => {
    renderWithIntl(<ZapiMessagesPage />);
    await screen.findByRole("checkbox", { name: /Achadinhos/ });

    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: /Parado/ }).disabled).toBe(true);
    const send = screen.getByRole("button", { name: /^Enviar para 0 grupos/ });
    expect((send as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: /Ofertas Tech/ }));
    fireEvent.change(screen.getByLabelText("Texto da mensagem"), {
      target: { value: "  Oferta do dia  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar para 1 grupo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(zapiApi.sendMessage).toHaveBeenCalledWith("Oferta do dia", ["g2"]));
    expect(await screen.findByText(/Mensagem na fila para 1 grupo/)).toBeTruthy();
  });

  it("'Marcar todos da lista' marca só os ativos que aparecem na busca", async () => {
    renderWithIntl(<ZapiMessagesPage />);
    await screen.findByRole("checkbox", { name: /Achadinhos/ });

    fireEvent.click(screen.getByRole("button", { name: "Marcar todos da lista" }));
    expect(screen.getByText(/^2 selecionados/)).toBeTruthy();
  });

  it("'Marcar todos da lista' para em 50 grupos (limite do servidor)", async () => {
    const many = Array.from({ length: 51 }, (_, i) => ({
      id: `m${i}`,
      label: `Grupo ${i}`,
      isActive: true,
      createdAt: "2026-12-01T10:00:00Z",
    }));
    jest.mocked(zapiApi.listConnections).mockResolvedValue(many);
    renderWithIntl(<ZapiMessagesPage />);
    await screen.findByRole("checkbox", { name: /Grupo 0 / });

    fireEvent.click(screen.getByRole("button", { name: "Marcar todos da lista" }));
    expect(screen.getByText(/^50 selecionados/)).toBeTruthy();
  });

  it("chega com o grupo marcado quando vem da página do grupo", async () => {
    renderWithIntl(<ZapiMessagesPage initialGroupId="g1" />);
    await screen.findByRole("checkbox", { name: /Achadinhos/ });

    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: /Achadinhos/ }).checked).toBe(
      true
    );
    await waitFor(() => expect(zapiApi.listMessages).toHaveBeenCalledWith({ connectionId: "g1" }));
  });
});
