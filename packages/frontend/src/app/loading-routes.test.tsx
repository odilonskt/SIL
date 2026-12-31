import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../messages/pt.json";

import AffiliateLinks from "./affiliate-links/loading";
import Analytics from "./analytics/loading";
import Automations from "./automations/loading";
import Bots from "./bots/loading";
import BotsProntos from "./bots/prontos/loading";
import BotsWhatsapp from "./bots/whatsapp/loading";
import Compose from "./compose/loading";
import Coupons from "./coupons/loading";
import DashboardCoupons from "./dashboard/coupons/loading";
import Dashboard from "./dashboard/loading";
import Notifications from "./notifications/loading";
import Products from "./products/loading";
import Profile from "./profile/loading";
import Reports from "./reports/loading";
import Billing from "./settings/billing/loading";
import Credentials from "./settings/credentials/loading";
import Settings from "./settings/loading";
import Mcp from "./settings/mcp/loading";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("@/components/layout/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div data-testid="shell">
      <h1>{title}</h1>
      <main>{children}</main>
    </div>
  ),
}));

type LoadingRoute = () => React.JSX.Element | Promise<React.JSX.Element>;

const ROUTES: Array<[string, LoadingRoute, string]> = [
  ["dashboard", Dashboard, "Visão geral"],
  ["products", Products, "Produtos"],
  ["affiliate-links", AffiliateLinks, "Links de Afiliado"],
  ["automations", Automations, "Automações"],
  ["reports", Reports, "Relatórios"],
  ["notifications", Notifications, "Notificações"],
  ["profile", Profile, "Meu Perfil"],
  ["settings", Settings, "Configurações"],
  ["settings/billing", Billing, "Assinatura e pagamentos"],
  ["settings/credentials", Credentials, "Credenciais"],
  ["settings/mcp", Mcp, "Conexões do MCP"],
  ["bots", Bots, "Bots"],
  ["bots/prontos", BotsProntos, "Bots"],
  ["bots/whatsapp", BotsWhatsapp, "Bots"],
  ["analytics", Analytics, "Análises"],
  ["compose", Compose, "Compor"],
  ["coupons", Coupons, pt.Pending.coupons.title],
  ["dashboard/coupons", DashboardCoupons, "Cupons"],
];

async function renderLoading(Loading: LoadingRoute) {
  // O loading.tsx devolve um Server Component assíncrono (RouteLoading): resolve-o à mão.
  const element = await Loading();
  const Route = element.type as (props: unknown) => Promise<React.JSX.Element>;
  return render(await Route(element.props));
}

describe("loading.tsx das rotas autenticadas", () => {
  it.each(ROUTES)(
    "%s: shell com o título e o esqueleto da tela",
    async (_route, Loading, title) => {
      await renderLoading(Loading);
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getAllByRole("status")).toHaveLength(1);
      const region = screen.getByRole("status");
      expect(region).toHaveAttribute("aria-busy", "true");
      expect(region).toHaveTextContent(pt.States.loading);
      expect(screen.getByRole("main").textContent).toBe(pt.States.loading);
    }
  );
});
