import { render, screen } from "@testing-library/react";

import { useAnalytics } from "@/hooks/useAnalytics";

import { RealTimeStats } from "./real-time-stats";

jest.mock("@/hooks/useAnalytics", () => ({ useAnalytics: jest.fn() }));

const mockAnalytics = (value: object) => (useAnalytics as jest.Mock).mockReturnValue(value);

describe("RealTimeStats", () => {
  afterEach(() => jest.resetAllMocks());

  it("erro: Alert destrutivo, sem classes de cor literal", async () => {
    mockAnalytics({ stats: null, isLoading: false, error: "Falhou" });
    render(<RealTimeStats />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Erro ao carregar métricas");
    expect(alert).toHaveTextContent("Falhou");
    expect(alert.className).toContain("text-destructive");
    expect(alert.className).not.toMatch(/red-\d/);
  });

  it("carregando: 4 esqueletos de altura fixa, sem texto de erro", async () => {
    mockAnalytics({ stats: null, isLoading: true, error: null });
    const { container } = render(<RealTimeStats />);

    await screen.findAllByText((_, el) => el?.className.includes("animate-pulse") ?? false);
    expect(container.querySelectorAll("[class*='animate-pulse'][class*='h-9']")).toHaveLength(4);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("com dados: mostra as quatro métricas sem sombra nem escala no hover", async () => {
    mockAnalytics({
      stats: { totalLinks: 10, totalClicks: 25, totalCampaigns: 4, activeCampaigns: 2 },
      isLoading: false,
      error: null,
    });
    const { container } = render(<RealTimeStats />);

    expect(await screen.findByText("Links Gerados")).toBeInTheDocument();
    expect(screen.getByText("50% ativas")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/hover:scale|hover:shadow|hover:-translate/);
  });
});
