import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { MyBotsPage } from "./my-bots-page";

const get = jest.fn<Promise<unknown>, [string, unknown?]>();
const post = jest.fn<Promise<unknown>, [string, unknown?]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string, config?: unknown) => get(url, config),
    post: (...args: [string, unknown?]) => post(...args),
  },
}));

const summary = {
  periodDays: 30,
  totals: { sent: 3, failed: 1, pending: 2, clicks: 7 },
  bots: [
    {
      connection: { id: "c1", platform: "TELEGRAM", label: "Meu canal", isActive: true },
      sent: 3,
      failed: 1,
      pending: 2,
      clicks: 7,
      successRate: 75,
      lastSentAt: "2026-11-10T10:00:00.000Z",
      lastError: "Token do bot recusado",
      consecutiveFailures: 3,
    },
  ],
  usage: { used: 12, limit: 50, extra: 30 },
  connectionUsage: { used: 1, limit: 1 },
};

function mockApi(): void {
  get.mockImplementation((url: string) =>
    Promise.resolve({ data: url === "/automation/bots/summary" ? summary : [] })
  );
}

describe("MyBotsPage", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it("mostra totais, números por bot e o último erro", async () => {
    mockApi();
    renderWithIntl(<MyBotsPage />);
    expect(
      await screen.findByText(/3 enviados · 1 falhas · 2 pendentes · 7 cliques · 75% de sucesso/)
    ).toBeInTheDocument();
    expect(screen.getByText("Último erro: Token do bot recusado")).toBeInTheDocument();
    expect(screen.getByText("Enviados")).toBeInTheDocument();
    expect(await screen.findByText("Log dos bots")).toBeInTheDocument();
  });

  it("mostra o consumo do plano e o alerta de falhas seguidas", async () => {
    mockApi();
    renderWithIntl(<MyBotsPage />);
    expect(await screen.findByText(/3 envios seguidos falharam/)).toBeInTheDocument();
    expect(screen.getByText("Publicações do plano neste mês")).toBeInTheDocument();
    expect(screen.getByText(/de 50/)).toBeInTheDocument();
    expect(screen.getByText("Pacote de posts extras: 30 disponíveis.")).toBeInTheDocument();
  });

  it("sem bots, o link leva aos canais na aba de campanhas", async () => {
    get.mockImplementation((url: string) =>
      Promise.resolve({
        data: url === "/automation/bots/summary" ? { ...summary, bots: [] } : [],
      })
    );
    renderWithIntl(<MyBotsPage />);
    expect(await screen.findByRole("link", { name: "Automações" })).toHaveAttribute(
      "href",
      "/automations?tab=campaigns#connections"
    );
  });

  it("o botão de comprar pacote manda só o id da oferta e mostra o erro da API", async () => {
    mockApi();
    post.mockRejectedValueOnce(new Error("falhou"));
    renderWithIntl(<MyBotsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Comprar 250 posts/ }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/payments/publication-pack/checkout", {
        offerId: "pack_250_12m",
      })
    );
    expect(await screen.findByText("Erro ao iniciar a compra do pacote")).toBeInTheDocument();
  });

  it("mostra os bots do plano e avisa quando o teto foi usado", async () => {
    mockApi();
    renderWithIntl(<MyBotsPage />);
    expect(await screen.findByText("Bots conectados (limite 1)")).toBeInTheDocument();
    expect(screen.getByText(/Você usou todos os bots do seu plano/)).toBeInTheDocument();
  });

  it("troca o período e pede à API com os dias escolhidos", async () => {
    mockApi();
    renderWithIntl(<MyBotsPage />);
    await screen.findByText("Seus bots");
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "7" } });
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith("/automation/bots/summary", { params: { days: 7 } })
    );
  });

  it("Testar chama o teste do bot e mostra a mensagem", async () => {
    mockApi();
    post.mockResolvedValue({ data: { ok: true, message: "Bot conectado" } });
    renderWithIntl(<MyBotsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Testar" }));
    expect(await screen.findByText("Bot conectado")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/automation/bots/c1/test");
  });

  it("mostra o erro da API (ex.: plano sem automação)", async () => {
    get.mockRejectedValue(new Error("x"));
    renderWithIntl(<MyBotsPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
