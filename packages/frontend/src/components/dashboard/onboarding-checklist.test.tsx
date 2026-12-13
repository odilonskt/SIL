import { fireEvent, screen, within } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { AnalyticsContext, type AnalyticsValue } from "@/hooks/analytics-provider";
import type { UserStats } from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { ONBOARDING_STEPS, OnboardingChecklist } from "./onboarding-checklist";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));

const ZERO: UserStats = { totalLinks: 0, totalClicks: 0, totalCampaigns: 0, activeCampaigns: 0 };

function setup(stats: UserStats | null = ZERO, userId: string | null = "u1") {
  (useAuth as jest.Mock).mockReturnValue({ user: userId ? { id: userId, name: "Ana" } : null });
  const value = { stats, isLoading: false, error: null } as unknown as AnalyticsValue;
  return renderWithIntl(
    <AnalyticsContext.Provider value={value}>
      <OnboardingChecklist />
    </AnalyticsContext.Provider>
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("OnboardingChecklist", () => {
  it("mostra os 6 passos na ordem do tutorial, com o primeiro como próximo", () => {
    setup();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(ONBOARDING_STEPS.length);
    expect(items[0]).toHaveTextContent("Cadastre seu ID de afiliado");
    expect(items[0]).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("0 de 6 concluídos")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("marca sozinho o que os números do painel provam (link, automação, clique)", () => {
    setup({ totalLinks: 2, totalClicks: 5, totalCampaigns: 1, activeCampaigns: 1 });
    expect(screen.getByText("3 de 6 concluídos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gere seu primeiro link/ })).toBeNull();
  });

  it("passo manual: marcar como feito avança o progresso e fica salvo por pessoa", () => {
    const { unmount } = setup();
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar como feito: Cadastre seu ID de afiliado" })
    );
    expect(screen.getByText("1 de 6 concluídos")).toBeInTheDocument();
    unmount();

    setup();
    expect(screen.getByText("1 de 6 concluídos")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Desfazer: Cadastre seu ID de afiliado" })
    ).toBeInTheDocument();
  });

  it("cada link Abrir tem nome próprio e leva à tela do passo", () => {
    setup();
    expect(
      screen.getByRole("link", { name: "Abrir: Gere seu primeiro link de afiliado" })
    ).toHaveAttribute("href", "/affiliate-links");
    expect(screen.getByRole("link", { name: "Ver o tutorial completo" })).toHaveAttribute(
      "href",
      "/docs/tutorial"
    );
  });

  it("some ao ocultar e continua oculto na próxima visita", () => {
    const { unmount } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar primeiros passos" }));
    expect(screen.queryByText("Primeiros passos")).toBeNull();
    unmount();

    setup();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
  });

  it("não aparece sem pessoa logada e tolera storage corrompido", () => {
    const { unmount } = setup(ZERO, null);
    expect(screen.queryByText("Primeiros passos")).toBeNull();
    unmount();

    window.localStorage.setItem("sil:onboarding:u1", "{não é json");
    setup();
    expect(screen.getByText("0 de 6 concluídos")).toBeInTheDocument();
  });
});
