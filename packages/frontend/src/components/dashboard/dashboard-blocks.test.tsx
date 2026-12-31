import { fireEvent, screen } from "@testing-library/react";

import { AnalyticsProvider } from "@/hooks/analytics-provider";
import * as client from "@/lib/api";
import { expectNoA11yViolations } from "@/test-utils/axe";
import { renderWithIntl } from "@/test-utils/intl";

import { MarketplaceBreakdown } from "./marketplace-breakdown";
import { RealTimeStats } from "./real-time-stats";
import { TopProducts } from "./top-products";

jest.mock("@/lib/api", () => ({
  getUserStats: jest.fn(),
  getClicksByMarketplace: jest.fn(),
  getTopProducts: jest.fn(),
}));
jest.mock("recharts", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    BarChart: ({ children }: { children?: React.ReactNode }) => (
      <div data-testid="grafico-marketplace">{children}</div>
    ),
    ResponsiveContainer: Passthrough,
    Bar: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
  };
});

const stats = jest.mocked(client.getUserStats);
const clicks = jest.mocked(client.getClicksByMarketplace);
const top = jest.mocked(client.getTopProducts);
const counts = () => [stats, clicks, top].map((m) => m.mock.calls.length);

const ok = () => {
  stats.mockResolvedValue({ totalLinks: 1, totalClicks: 2, totalCampaigns: 3, activeCampaigns: 4 });
  clicks.mockResolvedValue([{ marketplace: "ml", clickCount: 2 }]);
  top.mockResolvedValue([{ productId: "p1", name: "Fone X", clickCount: 9 }]);
};

function Blocks() {
  return (
    <AnalyticsProvider>
      <RealTimeStats />
      <MarketplaceBreakdown />
      <TopProducts />
    </AnalyticsProvider>
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  ok();
});

describe("blocos de analytics do dashboard", () => {
  it("carregando: esqueleto e anúncio, sem null", () => {
    const { container } = renderWithIntl(<Blocks />);
    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("status")).toHaveLength(3);
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("com dados: mostra o nome, 100% e subtítulo sem período; axe limpo", async () => {
    const { container } = renderWithIntl(<Blocks />);

    expect(await screen.findByText("Fone X", { selector: "p" })).toBeInTheDocument();
    expect(screen.getAllByText("100.0%").length).toBeGreaterThan(0);
    // O gráfico vem de um import dinâmico: aparece depois que o arquivo do recharts carrega.
    expect(await screen.findByTestId("grafico-marketplace")).toBeInTheDocument();
    expect(screen.queryByText(/Produto p1|ID:/)).toBeNull();
    expect(container).not.toHaveTextContent(/neste mês|this month/i);
    await expectNoA11yViolations(container);
  });

  it("vazio: textos de vazio e nenhum alerta", async () => {
    clicks.mockResolvedValue([]);
    top.mockResolvedValue([]);
    renderWithIntl(<Blocks />);

    expect(
      await screen.findByText(
        "Links novos vão direto para a loja: veja os cliques no painel de afiliado dela"
      )
    ).toBeVisible();
    expect(screen.getByText("Os produtos mais clicados aparecerão aqui")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("erro 500: alerta com retry, sem texto de vazio; retry faz 1 chamada por endpoint", async () => {
    stats.mockRejectedValueOnce(new Error("boom 500"));
    clicks.mockRejectedValueOnce(new Error("boom 500"));
    top.mockRejectedValueOnce(new Error("boom 500"));
    const { container } = renderWithIntl(<Blocks />);

    expect(await screen.findAllByRole("alert")).toHaveLength(3);
    expect(container).not.toHaveTextContent("boom 500");
    expect(
      screen.queryByText(/Nenhum clique registrado ainda|Nenhum produto clicado ainda/)
    ).toBeNull();
    expect(screen.queryByText("Os produtos mais clicados aparecerão aqui")).toBeNull();
    await expectNoA11yViolations(container);

    fireEvent.click(screen.getAllByRole("button", { name: "Tentar novamente" })[0]);
    expect(await screen.findByText("Fone X", { selector: "p" })).toBeInTheDocument();
    expect(counts()).toEqual([2, 2, 2]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("em inglês: título, retry e vazio em inglês", async () => {
    stats.mockRejectedValueOnce(new Error("x"));
    clicks.mockRejectedValueOnce(new Error("x"));
    top.mockRejectedValueOnce(new Error("x"));
    renderWithIntl(<Blocks />, "en");

    expect(await screen.findAllByRole("button", { name: "Try again" })).toHaveLength(3);
    expect(screen.getByText("Top products")).toBeInTheDocument();
    expect(screen.queryByText("Top produtos")).toBeNull();
  });
});
