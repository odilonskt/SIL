import { screen } from "@testing-library/react";

import { useAnalytics } from "@/hooks/useAnalytics";
import { renderWithIntl } from "@/test-utils/intl";

import { RealTimeStats } from "./real-time-stats";

jest.mock("@/hooks/useAnalytics", () => ({ useAnalytics: jest.fn() }));

const mockAnalytics = (value: object) =>
  (useAnalytics as jest.Mock).mockReturnValue({ refetch: jest.fn(), ...value });

describe("RealTimeStats", () => {
  afterEach(() => jest.resetAllMocks());

  it("erro: alerta destrutivo com texto fixo, sem a mensagem do servidor", async () => {
    mockAnalytics({ stats: null, isLoading: false, error: "Falhou" });
    renderWithIntl(<RealTimeStats />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Erro ao carregar métricas");
    expect(alert).not.toHaveTextContent("Falhou");
    expect(alert.className).toContain("text-destructive");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });

  it("carregando: 4 esqueletos de altura fixa, sem texto de erro", () => {
    mockAnalytics({ stats: null, isLoading: true, error: null });
    const { container } = renderWithIntl(<RealTimeStats />);

    expect(container.querySelectorAll("[class*='animate-pulse'][class*='h-9']")).toHaveLength(4);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando o painel...");
  });

  it("com dados: mostra as quatro métricas sem sombra nem escala no hover", () => {
    mockAnalytics({
      stats: { totalLinks: 10, totalClicks: 25, totalCampaigns: 4, activeCampaigns: 2 },
      isLoading: false,
      error: null,
    });
    const { container } = renderWithIntl(<RealTimeStats />);

    expect(screen.getByText("Links gerados")).toBeInTheDocument();
    expect(screen.getByText("50% ativas")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/hover:scale|hover:shadow|hover:-translate/);
  });

  it("em inglês não sobra texto em português", () => {
    mockAnalytics({
      stats: { totalLinks: 10, totalClicks: 25, totalCampaigns: 4, activeCampaigns: 2 },
      isLoading: false,
      error: null,
    });
    renderWithIntl(<RealTimeStats />, "en");

    expect(screen.queryByText("Links gerados")).toBeNull();
    expect(screen.getByText("50% active")).toBeInTheDocument();
  });
});
