import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";

import { BotLogsSection } from "./bot-logs-section";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

const get = jest.mocked(api.get);
const connections = [
  { id: "c1", platform: "TELEGRAM" as const, label: "Meu canal", isActive: true, createdAt: "" },
];
const log = {
  id: "t1",
  status: "FAILED",
  sentAt: null,
  errorMessage: "Telegram respondeu 403",
  connection: { id: "c1", platform: "TELEGRAM", label: "Meu canal" },
  salesPost: { id: "p1", message: "Oferta do dia", createdAt: "2026-01-01T00:00:00.000Z" },
};

describe("BotLogsSection", () => {
  beforeEach(() => get.mockReset());

  it("lista o envio com status e erro", async () => {
    get.mockResolvedValue({ data: [log] });
    render(<BotLogsSection connections={connections} />);
    expect(await screen.findByText("Telegram respondeu 403")).toBeInTheDocument();
    expect(screen.getByText("Falhou")).toBeInTheDocument();
    expect(screen.getByText("Oferta do dia")).toBeInTheDocument();
  });

  it("filtra só falhas e por canal na API", async () => {
    get.mockResolvedValue({ data: [] });
    render(<BotLogsSection connections={connections} />);
    expect(await screen.findByText("Nenhum envio registrado.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Só falhas" }));
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith("/automation/bots/logs", {
        params: { connectionId: undefined, status: "FAILED" },
      })
    );
    fireEvent.change(screen.getByLabelText("Filtrar por canal"), { target: { value: "c1" } });
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith("/automation/bots/logs", {
        params: { connectionId: "c1", status: "FAILED" },
      })
    );
  });

  it("mostra erro da API (ex.: 403 de plano)", async () => {
    get.mockRejectedValue(new Error("x"));
    render(<BotLogsSection connections={[]} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
