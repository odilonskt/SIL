import { screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import * as client from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import pt from "../../../messages/pt.json";

import DashboardPage from "./page";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ user: { name: "Ana Souza" } }),
}));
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
  getClicksByCategory: jest.fn(),
  getTopProducts: jest.fn(),
  getAutomationPipelineSummary: jest.fn(),
  getSalesPosts: jest.fn(),
  getMyActivity: jest.fn(),
}));

const api = jest.mocked(client);

beforeEach(() => {
  jest.resetAllMocks();
  api.getUserStats.mockResolvedValue({
    totalLinks: 1,
    totalClicks: 2,
    totalCampaigns: 3,
    activeCampaigns: 4,
  });
  api.getClicksByMarketplace.mockResolvedValue([{ marketplace: "ml", clickCount: 2 }]);
  api.getClicksByCategory.mockResolvedValue([]);
  api.getTopProducts.mockResolvedValue([{ productId: "p1", name: "Fone X", clickCount: 9 }]);
  api.getAutomationPipelineSummary.mockResolvedValue({
    scheduled: 1,
    queued: 0,
    published: 0,
    failed: 0,
  });
  api.getSalesPosts.mockResolvedValue([]);
  api.getMyActivity.mockResolvedValue({
    items: [],
    meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
  });
});

describe("DashboardPage", () => {
  it("monta 1 provider: 3 de analytics, 1 de categoria, 2 de automação e 1 de atividade, com esqueleto inicial", async () => {
    const { container } = renderWithIntl(await DashboardPage());

    expect(container.querySelectorAll("[class*='animate-pulse']").length).toBeGreaterThan(0);
    expect(await screen.findByText("Fone X", { selector: "p" })).toBeInTheDocument();
    expect(await screen.findByText("Nenhum post ainda.")).toBeInTheDocument();

    for (const fn of [
      api.getUserStats,
      api.getClicksByMarketplace,
      api.getClicksByCategory,
      api.getTopProducts,
      api.getAutomationPipelineSummary,
      api.getSalesPosts,
      api.getMyActivity,
    ]) {
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });
});
