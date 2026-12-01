import type { ReactElement } from "react";

import { screen, waitFor } from "@testing-library/react";

import { AffiliateLinksList } from "@/components/affiliate-links/affiliate-links-list";
import { useAuth } from "@/components/auth/auth-provider";
import { AutomationsPage } from "@/components/automations/automations-page";
import { BotsAdminPage } from "@/components/bots/bots-admin-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { ProductsList } from "@/components/products/products-list";
import { ReportsPage } from "@/components/reports/reports-page";
import api from "@/lib/api";

import { expectNoA11yViolations } from "./axe";
import { renderWithIntl } from "./intl";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/avatar-dropdown", () => ({ AvatarDropdown: () => null }));
jest.mock("@/components/layout/app-sidebar", () => ({ AppSidebar: () => null, navigation: [] }));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const mockedApi = api as unknown as { get: jest.Mock };

global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
global.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
  root = null;
  rootMargin = "";
  thresholds = [];
};
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});
const proto = Element.prototype as unknown as Record<string, unknown>;
proto.hasPointerCapture ??= () => false;
proto.releasePointerCapture ??= () => undefined;
proto.scrollIntoView ??= () => undefined;

const PRODUCT = {
  id: "p1",
  name: "Fone Bluetooth",
  description: "Fone sem fio",
  categoryId: "c1",
  category: { id: "c1", name: "Eletrônicos" },
  status: "APPROVED",
  price: 99.9,
  originalPrice: null,
  imageUrl: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  _count: { feedbacks: 3, views: 7 },
};

const CAMPAIGN = {
  id: "ca1",
  name: "Ofertas da semana",
  status: "ACTIVE",
  approvalMode: "AUTOMATIC",
  templateId: "t1",
  connectionId: "co1",
  intervalMinutes: 30,
  minPrice: null,
  maxPrice: null,
  minDiscountPercent: null,
  minRating: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  template: { id: "t1", name: "Padrão" },
  connection: { id: "co1", platform: "TELEGRAM", label: "Canal Ofertas", isActive: true },
  products: [{ product: { id: "p1", name: "Fone Bluetooth" } }],
};

const ADMIN_CONNECTION = {
  id: "co1",
  platform: "TELEGRAM",
  label: "Canal Ofertas",
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
  user: { id: "1", name: "Ana", email: "ana@example.com" },
};

function respond(populated: boolean): void {
  mockedApi.get.mockImplementation((url: string) => {
    if (url === "/products") {
      const products = populated ? [PRODUCT] : [];
      return Promise.resolve({
        data: { products, meta: { total: products.length, page: 1, limit: 10, totalPages: 1 } },
      });
    }
    if (url === "/products/stats") {
      return Promise.resolve({ data: { totalProducts: 1, totalViews: 2, totalFeedbacks: 3 } });
    }
    if (url === "/analytics/affiliate-links") {
      return Promise.resolve({ data: { totalLinks: 0, totalClicks: 0, links: [] } });
    }
    if (url === "/campaigns") {
      return Promise.resolve({ data: populated ? [CAMPAIGN] : [] });
    }
    if (url === "/automation/connections/admin") {
      return Promise.resolve({ data: populated ? [ADMIN_CONNECTION] : [] });
    }
    if (url === "/analytics/campaigns") {
      return Promise.resolve({ data: { campaigns: [] } });
    }
    if (url === "/analytics/dashboard") {
      return Promise.resolve({
        data: {
          totals: {
            users: 1,
            activeUsers: 1,
            products: 1,
            feedbacks: 0,
            categories: 1,
            likes: 0,
            views: 0,
            averageRating: null,
          },
          topProducts: [],
        },
      });
    }
    return Promise.resolve({ data: [] });
  });
}

beforeEach(() => {
  mockedApi.get.mockReset();
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: "1", name: "Ana", role: "ADMIN" },
    isLoading: false,
  });
});

// Telas sem skeleton aria-busy esperam por um texto que só existe depois de
// carregar (vazia, com dados). As demais esperam o aria-busy sair.
const loaded: Record<string, [string, string]> = {
  automações: ["Nenhuma automação configurada ainda.", "Ofertas da semana"],
  bots: ["Nenhum bot cadastrado ainda.", "Canal Ofertas"],
  relatórios: ["Links gerados", "Links gerados"],
};

const screens: Array<[string, () => ReactElement]> = [
  ["produtos", () => <ProductsList />],
  ["links de afiliado", () => <AffiliateLinksList />],
  ["automações", () => <AutomationsPage />],
  ["bots", () => <BotsAdminPage />],
  ["relatórios", () => <ReportsPage />],
  ["notificações", () => <NotificationsList />],
];

describe.each([
  ["vazia", false],
  ["com dados", true],
])("axe nas telas logadas (%s)", (_label, populated) => {
  it.each(screens)("%s não tem violações", async (_name, make) => {
    respond(populated);
    const { container } = renderWithIntl(<DashboardShell title="Tela">{make()}</DashboardShell>);
    const text = loaded[_name]?.[populated ? 1 : 0];
    if (text) {
      await screen.findAllByText(text);
    }
    // Espera o carregamento sair: sem skeleton/aria-busy ativo.
    await waitFor(() => expect(container.querySelector("[aria-busy='true']")).toBeNull());
    await expectNoA11yViolations(container);
  });
});
