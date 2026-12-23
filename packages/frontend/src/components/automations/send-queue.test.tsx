import { fireEvent, screen } from "@testing-library/react";

import * as client from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { SendQueue } from "./send-queue";

jest.mock("@/lib/api", () => ({ getSalesPostsByStatus: jest.fn(), SALES_POSTS_LIMIT: 50 }));
const list = jest.mocked(client.getSalesPostsByStatus);

const failed = {
  id: "s1",
  message: "Oferta de exemplo",
  imageUrl: null,
  status: "FAILED" as const,
  createdAt: "2026-12-01T12:00:00Z",
  targets: [
    {
      status: "FAILED" as const,
      sentAt: null,
      errorMessage: "Bot removido do grupo",
      connection: { platform: "TELEGRAM" as const, label: "Canal teste" },
    },
  ],
};

beforeEach(() => jest.resetAllMocks());

describe("SendQueue", () => {
  it("lista tudo e filtra no servidor ao escolher a situação", async () => {
    list.mockResolvedValueOnce([failed]).mockResolvedValueOnce([]);
    renderWithIntl(<SendQueue />);

    expect(await screen.findByText("Oferta de exemplo")).toBeInTheDocument();
    expect(screen.getByText(/Bot removido do grupo/)).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(undefined);

    fireEvent.click(screen.getByRole("button", { name: "Enviado" }));
    expect(await screen.findByText("Nenhum envio com essa situação.")).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith("SENT");
    expect(screen.getByRole("button", { name: "Enviado" })).toHaveAttribute("aria-pressed", "true");
  });

  it("mostra o erro e tenta de novo", async () => {
    list.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce([]);
    renderWithIntl(<SendQueue />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nada na fila ainda.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compor publicação" })).toHaveAttribute(
      "href",
      "/compose"
    );
  });
});
