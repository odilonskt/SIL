import { screen } from "@testing-library/react";

import { zapiApi } from "@/components/zapi/zapi-api";
import * as client from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import DashboardPage from "./page";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ user: { name: "Ana Souza" } }),
}));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));
jest.mock("@/components/layout/dashboard-shell", () => ({
  DashboardShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
jest.mock("@/components/magicui/blur-fade", () => ({
  BlurFade: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("recharts", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    AreaChart: Passthrough,
    Area: () => null,
    BarChart: Passthrough,
    ResponsiveContainer: Passthrough,
    Bar: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
  };
});
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  getUserStats: jest.fn(),
  getClicksByMarketplace: jest.fn(),
  getTopProducts: jest.fn(),
  getAutomationPipelineSummary: jest.fn(),
  getSalesPosts: jest.fn(),
  getMySubscription: jest.fn(),
  getPlans: jest.fn(),
  getChannelAnalytics: jest.fn(),
  getContentTemplates: jest.fn(),
  getCampaignsOverview: jest.fn(),
  listMarketplaceTags: jest.fn(),
  listSocialConnections: jest.fn(),
}));

const api = jest.mocked(client);
const listConnections = jest.mocked(zapiApi.listConnections);

beforeEach(() => {
  jest.resetAllMocks();
  api.getUserStats.mockResolvedValue({
    totalLinks: 1,
    totalClicks: 2,
    totalCampaigns: 3,
    activeCampaigns: 4,
  });
  api.getClicksByMarketplace.mockResolvedValue([{ marketplace: "ml", clickCount: 2 }]);
  api.getTopProducts.mockResolvedValue([{ productId: "p1", name: "Fone X", clickCount: 9 }]);
  api.getAutomationPipelineSummary.mockResolvedValue({
    scheduled: 1,
    queued: 0,
    published: 0,
    failed: 0,
  });
  api.getSalesPosts.mockResolvedValue([]);
  // Chaves de API: o passo "Conecte sua IA" do guia.

  jest.mocked(api.default.get).mockResolvedValue({ data: [] });
  api.getMySubscription.mockResolvedValue({ subscription: null, payments: [] });
  api.getPlans.mockResolvedValue([]);
  listConnections.mockResolvedValue([]);
  api.getChannelAnalytics.mockResolvedValue({
    period: "weekly",
    timezone: "UTC",
    total: 5,
    truncated: true,
    series: [{ bucket: new Date().toISOString(), platform: null, clicks: 5 }],
  });
  api.getContentTemplates.mockResolvedValue([]);
  api.getCampaignsOverview.mockResolvedValue([]);
  api.listMarketplaceTags.mockResolvedValue([]);
  api.listSocialConnections.mockResolvedValue([
    { id: "s1", platform: "TELEGRAM", label: "Promo", isActive: true, createdAt: "" },
  ]);
});

describe("DashboardPage", () => {
  it("monta 6 blocos (analytics, plano, bots, automação), com esqueleto inicial e uma chamada por endpoint", async () => {
    const { container } = renderWithIntl(<DashboardPage />);

    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
    expect(await screen.findByText("Fone X", { selector: "p" })).toBeInTheDocument();
    expect(await screen.findByText("Nenhum post ainda.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Ver planos" })).toHaveAttribute(
      "href",
      "/precos"
    );
    expect(await screen.findByText("Desconectado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir bots" })).toHaveAttribute("href", "/bots");

    // Stats: uma leitura do período (provider) e uma do total (guia e "Links de afiliado" dividem).
    expect(api.getUserStats).toHaveBeenCalledTimes(2);
    for (const fn of [
      api.getClicksByMarketplace,
      api.getTopProducts,
      api.getAutomationPipelineSummary,
      api.getSalesPosts,
      api.getMySubscription,
      api.getPlans,
      listConnections,
      api.getChannelAnalytics,
      api.getContentTemplates,
      api.getCampaignsOverview,
      api.listMarketplaceTags,
      api.listSocialConnections,
    ]) {
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });

  it("uma leitura com 403 não apaga a página", async () => {
    api.getCampaignsOverview.mockRejectedValue({ isAxiosError: true, response: { status: 403 } });
    renderWithIntl(<DashboardPage />);

    expect(await screen.findByText("Telegram: Promo", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Configurado")).toBeInTheDocument();
    expect(await screen.findByText(/há mais cliques do que o limite/)).toBeInTheDocument();
    expect(await screen.findByText(/Disponível nos planos com automação/)).toBeInTheDocument();
    expect(await screen.findByRole("complementary", { name: "Próximo passo" })).toBeInTheDocument();
  });
});
