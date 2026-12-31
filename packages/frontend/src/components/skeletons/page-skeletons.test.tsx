import { render, screen } from "@testing-library/react";

import {
  AdminHomeSkeleton,
  AdminProductsSkeleton,
  AffiliateLinksSkeleton,
  AffiliationsSkeleton,
  AutomationsSkeleton,
  BillingSkeleton,
  BotsSkeleton,
  ComposeSkeleton,
  CouponsSkeleton,
  CredentialsSkeleton,
  DashboardSkeleton,
  McpSkeleton,
  FeedbackSkeleton,
  NotificationsSkeleton,
  PendingSkeleton,
  ProductsSkeleton,
  ProfileSkeleton,
  ReportsSkeleton,
  SettingsSkeleton,
  StaffAnalyticsSkeleton,
  StaffSupportSkeleton,
  StepCardsSkeleton,
  TicketsSkeleton,
  UsersSkeleton,
} from "./page-skeletons";

const PAGES = {
  DashboardSkeleton,
  ProductsSkeleton,
  AffiliateLinksSkeleton,
  AutomationsSkeleton,
  ReportsSkeleton,
  NotificationsSkeleton,
  ProfileSkeleton,
  SettingsSkeleton,
  CredentialsSkeleton,
  McpSkeleton,
  BillingSkeleton,
  BotsSkeleton,
  StepCardsSkeleton,
  AdminHomeSkeleton,
  UsersSkeleton,
  AdminProductsSkeleton,
  CouponsSkeleton,
  TicketsSkeleton,
  StaffSupportSkeleton,
  StaffAnalyticsSkeleton,
  ComposeSkeleton,
  FeedbackSkeleton,
  PendingSkeleton,
  AffiliationsSkeleton,
};

describe("esqueletos de página", () => {
  it.each(Object.entries(PAGES))(
    "%s: um único status ocupado, só o rótulo como texto, blocos ocultos",
    (_name, Page) => {
      const { container } = render(<Page />);
      expect(screen.getAllByRole("status")).toHaveLength(1);
      const region = screen.getByRole("status");
      expect(region).toHaveAttribute("aria-busy", "true");
      expect(region).toHaveTextContent(/^Carregando…$/);
      expect(container.textContent).toBe("Carregando…");
      container
        .querySelectorAll("[data-slot='skeleton']")
        .forEach((el) => expect(el.closest("[aria-hidden='true']")).not.toBeNull());
      expect(container.innerHTML).not.toMatch(/(?:bg|text|border)-(?:gray|slate|zinc|neutral)\b/);
    }
  );

  it("aceita o rótulo traduzido", () => {
    render(<ProductsSkeleton label="Loading…" />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Loading…$/);
  });

  it("produtos: três métricas em sm:grid-cols-3, filtros e grade", () => {
    const { container } = render(<ProductsSkeleton />);
    expect(container.querySelector(".sm\\:grid-cols-3")).not.toBeNull();
    expect(container.querySelectorAll(".xl\\:grid-cols-3 > .rounded-card")).toHaveLength(3);
  });

  it("links de afiliado: duas métricas em sm:grid-cols-2 e cartões com ação", () => {
    const { container } = render(<AffiliateLinksSkeleton />);
    expect(container.querySelector(".sm\\:grid-cols-2")).not.toBeNull();
    expect(container.querySelectorAll(".space-y-3 > .rounded-card")).toHaveLength(3);
  });

  it("dashboard: quatro métricas e o par gráfico + ranking em lg:grid-cols-3", () => {
    const { container } = render(<DashboardSkeleton />);
    expect(container.querySelector(".lg\\:grid-cols-4")).not.toBeNull();
    expect(container.querySelector(".lg\\:grid-cols-3 .lg\\:col-span-2")).not.toBeNull();
  });

  it("bots: contêiner max-w-5xl e tabela de cinco colunas", () => {
    const { container } = render(<BotsSkeleton />);
    expect(container.querySelector(".max-w-5xl")).not.toBeNull();
    expect(container.innerHTML).toContain("repeat(5, minmax(0, 1fr))");
  });

  it("notificações e perfil usam o contêiner max-w-2xl das telas", () => {
    expect(render(<NotificationsSkeleton />).container.querySelector(".max-w-2xl")).not.toBeNull();
    expect(render(<ProfileSkeleton />).container.querySelector(".max-w-2xl")).not.toBeNull();
  });
});
