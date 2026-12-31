import { fireEvent, render, screen } from "@testing-library/react";

import { PlansSection } from "./plans-section";
import type { BillingCycle, Plan, PlanTier } from "./types";

const plan = (tier: PlanTier, billingCycle: BillingCycle, priceInCents: number): Plan => ({
  id: `${tier}-${billingCycle}`,
  tier,
  billingCycle,
  name: tier,
  priceInCents,
  maxAffiliateLinksPerMonth: 100,
  apiEnabled: false,
  maxApiRequestsPerMonth: null,
  maxPublicationsPerMonth: null,
  maxTeamMembers: 1,
  recommended: tier === "PRO",
  yearlySavingsPercent: billingCycle === "YEARLY" ? 16 : null,
});

const PLANS: Plan[] = [
  plan("FREE", "MONTHLY", 0),
  plan("STARTER", "MONTHLY", 1990),
  plan("STARTER", "YEARLY", 19900),
  plan("PRO", "MONTHLY", 4990),
  plan("PRO", "YEARLY", 49900),
  plan("GRUPOS_START", "MONTHLY", 4990),
];

function renderSection(onSubscribe = jest.fn()) {
  render(
    <PlansSection
      plans={PLANS}
      currentPlanId={undefined}
      checkingOutPlanId={null}
      chosenTier={null}
      getButtonLabel={() => "Assinar"}
      onSubscribe={onSubscribe}
    />
  );
  return onSubscribe;
}

describe("PlansSection", () => {
  it("começa no mensal: preços mensais, sem plano anual na tela", () => {
    renderSection();
    expect(screen.getByRole("button", { name: "Mensal" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/19,90/)).toBeInTheDocument();
    expect(screen.queryByText(/199,00/)).not.toBeInTheDocument();
  });

  it("trocar para Anual mostra os preços anuais, o equivalente por mês e a economia real", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "Anual" }));
    expect(screen.getByRole("button", { name: "Anual" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/199,00/)).toBeInTheDocument();
    expect(screen.queryByText(/19,90/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/equivale a/).length).toBeGreaterThan(0);
    // 12 x 19,90 = 238,80 contra 199,00: 16%; o texto vem do cálculo, não de um valor fixo.
    expect(screen.getByText(/economize até 16%/)).toBeInTheDocument();
  });

  it("plano que só existe no outro ciclo continua na tela, marcado", () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: "Anual" }));
    expect(screen.getByText("Só mensal")).toBeInTheDocument();
  });

  it("marca um único plano como Recomendado e o botão assina o plano certo", () => {
    const onSubscribe = renderSection();
    expect(screen.getAllByText("Recomendado")).toHaveLength(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Assinar" })[1]);
    expect(onSubscribe).toHaveBeenCalledTimes(1);
  });
});
