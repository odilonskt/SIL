import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../messages/pt.json";

import AffiliateLinks from "./affiliate-links/loading";
import Automations from "./automations/loading";
import Bots from "./bots/loading";
import Dashboard from "./dashboard/loading";
import Notifications from "./notifications/loading";
import Products from "./products/loading";
import Profile from "./profile/loading";
import Reports from "./reports/loading";
import Billing from "./settings/billing/loading";
import Credentials from "./settings/credentials/loading";
import Settings from "./settings/loading";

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

const ROUTES: Array<[string, () => React.JSX.Element, string]> = [
  ["dashboard", Dashboard, "Dashboard"],
  ["products", Products, "Produtos"],
  ["affiliate-links", AffiliateLinks, "Links de Afiliado"],
  ["automations", Automations, "Automações"],
  ["reports", Reports, "Relatórios"],
  ["notifications", Notifications, "Notificações"],
  ["profile", Profile, "Meu Perfil"],
  ["settings", Settings, "Configurações"],
  ["settings/billing", Billing, "Assinatura e pagamentos"],
  ["settings/credentials", Credentials, "Credenciais"],
  ["bots", Bots, "Bots"],
];

async function renderLoading(Loading: () => React.JSX.Element) {
  // O loading.tsx devolve um Server Component assíncrono (RouteLoading): resolve-o à mão.
  const element = Loading();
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
