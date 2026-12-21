import { screen, within } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import SupportPage from "./page";

jest.mock("@/components/layout/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
jest.mock("@/components/support/help-form", () => ({
  HelpForm: () => <div>formulário de chamado</div>,
}));

describe("Página de suporte no painel", () => {
  it("tem título, atalhos para tutorial, documentação, FAQ e central de ajuda, e o formulário de chamado", () => {
    renderWithIntl(<SupportPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Suporte" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Atalhos de ajuda" });
    const hrefs = within(nav)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(["/docs/tutorial", "/docs", "/docs/perguntas-frequentes", "/help"]);
    expect(within(nav).getByRole("link", { name: /Tutorial/ })).toBeInTheDocument();
    expect(screen.getByText("formulário de chamado")).toBeInTheDocument();
  });

  it("os atalhos vêm do i18n (en)", () => {
    renderWithIntl(<SupportPage />, "en");
    expect(screen.getByRole("heading", { name: "How can we help?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Documentation/ })).toHaveAttribute("href", "/docs");
  });
});
