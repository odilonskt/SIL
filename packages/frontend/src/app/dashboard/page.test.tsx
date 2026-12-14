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
  getUserStats: jest.fn(),
  getClicksByMarketplace: jest.fn(),
  getTopProducts: jest.fn(),
  getAutomationPipelineSummary: jest.fn(),
  getSalesPosts: jest.fn(),
  getMySubscription: jest.fn(),
  getPlans: jest.fn(),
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
  api.getMySubscription.mockResolvedValue({ subscription: null, payments: [] });
  api.getPlans.mockResolvedValue([]);
  listConnections.mockResolvedValue([]);
});

describe("DashboardPage", () => {
  it("monta 6 blocos (analytics, plano, bots, automação), com esqueleto inicial e uma chamada por endpoint", async () => {
    const { container } = renderWithIntl(<DashboardPage />);

    expect(container.querySelectorAll("[class*='animate-pulse']").length).toBeGreaterThan(0);
    expect(await screen.findByText("Fone X", { selector: "p" })).toBeInTheDocument();
    expect(await screen.findByText("Nenhum post ainda.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Ver planos" })).toHaveAttribute(
      "href",
      "/precos"
    );
    expect(await screen.findByText("Desconectado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir bots" })).toHaveAttribute("href", "/bots");

    for (const fn of [
      api.getUserStats,
      api.getClicksByMarketplace,
      api.getTopProducts,
      api.getAutomationPipelineSummary,
      api.getSalesPosts,
      api.getMySubscription,
      api.getPlans,
      listConnections,
    ]) {
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });
});
