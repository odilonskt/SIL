import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import pt from "../../../messages/pt.json";

import AutomationsRoutePage from "./page";

jest.mock("next-intl/server", () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("@/components/layout/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
jest.mock("@/components/automations/dynamic-dashboard", () => ({
  DynamicDashboard: () => <h2>Dashboard</h2>,
}));
jest.mock("@/components/automations/campaign-timeline", () => ({
  CampaignTimeline: () => <h2>Timeline de Campanhas</h2>,
}));
jest.mock("@/components/automations/automations-page", () => ({
  AutomationsPage: () => <h2>Campanhas</h2>,
}));

describe("/automations", () => {
  it("tem as abas Dashboard, Timeline, Campanhas e Fila, nessa ordem, sem Criar", async () => {
    render(await AutomationsRoutePage());

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Dashboard", "Timeline", "Campanhas", "Fila de envios"]);
    expect(screen.queryByRole("tab", { name: "Criar" })).not.toBeInTheDocument();
  });

  it("tem exatamente um heading de nível 1, Automações", async () => {
    render(await AutomationsRoutePage());

    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent("Automações");
  });
});
