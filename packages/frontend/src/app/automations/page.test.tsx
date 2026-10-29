import { render, screen } from "@testing-library/react";

import AutomationsRoutePage from "./page";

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
  it("tem as abas Dashboard, Timeline e Campanhas, nessa ordem, sem Criar", () => {
    render(<AutomationsRoutePage />);

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Dashboard", "Timeline", "Campanhas"]);
    expect(screen.queryByRole("tab", { name: "Criar" })).not.toBeInTheDocument();
  });

  it("tem exatamente um heading de nível 1, Automações", () => {
    render(<AutomationsRoutePage />);

    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent("Automações");
  });
});
