import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import type { Plan } from "@/components/settings/types";
import { getPlans, trackFunnelStep } from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { PricingMatrix, buildRows, plansForCycle, yearlySavingsPercent } from "./pricing-matrix";

jest.mock("@/lib/api", () => ({ getPlans: jest.fn(), trackFunnelStep: jest.fn() }));

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn(() => ({ user: null })) }));

const plansApi = jest.mocked(getPlans);

const base: Plan = {
  id: "free",
  tier: "FREE",
  billingCycle: "MONTHLY",
  name: "Grátis",
  priceInCents: 0,
  maxAffiliateLinksPerMonth: 10,
  apiEnabled: false,
  maxApiRequestsPerMonth: null,
  maxPublicationsPerMonth: 7,
  maxTeamMembers: 1,
};
const pro: Plan = {
  ...base,
  id: "pro-m",
  tier: "PRO",
  name: "Profissional",
  priceInCents: 4321,
  apiEnabled: true,
  maxAffiliateLinksPerMonth: null,
};
const proYear: Plan = { ...pro, id: "pro-y", billingCycle: "YEARLY", priceInCents: 43210 };

describe("lógica da matriz", () => {
  it("FREE aparece nos dois ciclos e a ordem é por preço", () => {
    expect(plansForCycle([proYear, pro, base], "YEARLY").map((p) => p.id)).toEqual([
      "free",
      "pro-y",
    ]);
  });

  it("omite linhas que o backend ainda não expõe", () => {
    expect(buildRows([base, pro]).map((r) => r.key)).not.toContain("automaticMode");
    const withMode = [base, pro].map((p) => ({ ...p, automaticModeEnabled: p.tier === "PRO" }));
    expect(buildRows(withMode).map((r) => r.key)).toContain("automaticMode");
  });

  it("calcula a economia do anual a partir dos preços, nunca digitada", () => {
    expect(yearlySavingsPercent([pro, proYear], "PRO")).toBe(16);
    expect(yearlySavingsPercent([base], "FREE")).toBeNull();
    expect(yearlySavingsPercent([pro], "PRO")).toBeNull();
    const noSavings = { ...proYear, priceInCents: pro.priceInCents * 12 };
    expect(yearlySavingsPercent([pro, noSavings], "PRO")).toBeNull();
  });

  it("linha marketplaces é informativa: texto igual em todos os planos, sem número", () => {
    const row = buildRows([base, pro]).find((r) => r.key === "marketplaces");
    expect(row?.cells).toEqual([{ kind: "text" }, { kind: "text" }]);
  });

  it("linha de automação mostra Incluído/Não incluído quando a API envia o campo", async () => {
    const withMode = [base, pro].map((p) => ({ ...p, automaticModeEnabled: p.tier === "PRO" }));
    plansApi.mockResolvedValue(withMode);
    renderWithIntl(<PricingMatrix />);
    const label = await screen.findByRole("rowheader", { name: "Modo automático" });
    const cells = label.closest("tr")!.querySelectorAll("td");
    expect(cells[0]).toHaveTextContent("Não incluído");
    expect(cells[1]).toHaveTextContent("Incluído");
    expect(screen.getByRole("rowheader", { name: "Marketplaces" })).toBeInTheDocument();
  });
});

describe("PricingMatrix", () => {
  const auth = jest.mocked(useAuth);
  beforeEach(() => auth.mockReturnValue({ user: null } as ReturnType<typeof useAuth>));
  afterEach(() => jest.resetAllMocks());

  it("logado vai para a assinatura, não para o cadastro", async () => {
    auth.mockReturnValue({ user: { id: "u" } } as ReturnType<typeof useAuth>);
    plansApi.mockResolvedValue([base, pro]);
    renderWithIntl(<PricingMatrix />);

    expect(await screen.findByRole("link", { name: "Assinar" })).toHaveAttribute(
      "href",
      "/settings/billing?plan=PRO"
    );
    expect(screen.getByRole("link", { name: "Começar grátis" })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
  });

  it("funil: conta um acesso por tela e o clique em assinar, não o do plano grátis", async () => {
    plansApi.mockResolvedValue([base, pro]);
    renderWithIntl(<PricingMatrix />);
    fireEvent.click(await screen.findByRole("link", { name: "Começar grátis" }));
    fireEvent.click(screen.getByRole("link", { name: "Assinar" }));
    expect(jest.mocked(trackFunnelStep).mock.calls).toEqual([
      ["pricing_view"],
      ["subscribe_click"],
    ]);
  });

  it("sem automação não anuncia publicações ilimitadas nem membros de equipe", () => {
    const free = { ...base, automaticModeEnabled: false, maxPublicationsPerMonth: null };
    const rows = buildRows([free]);
    expect(rows.find((r) => r.key === "publicationsPerMonth")?.cells).toEqual([
      { kind: "bool", value: false },
    ]);
    expect(rows.map((r) => r.key)).not.toContain("teamMembers");
  });

  it("lê valores da API: nulo = Ilimitado, falso = Não incluído, CTA por plano", async () => {
    plansApi.mockResolvedValue([base, pro, proYear]);
    renderWithIntl(<PricingMatrix />);

    expect((await screen.findAllByText("7", { selector: "td" })).length).toBeGreaterThan(0);
    expect(screen.getByText("Ilimitado")).toBeInTheDocument();
    expect(screen.getByText("Não incluído")).toBeInTheDocument();
    expect(screen.getByText("Recomendado")).toBeInTheDocument();
    expect(screen.queryByText(/mais vendido/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Começar grátis" })).toHaveAttribute(
      "href",
      "/register"
    );
    expect(screen.getByRole("link", { name: "Assinar" })).toHaveAttribute(
      "href",
      "/register?plan=PRO"
    );
    expect(screen.getByText(/43,21/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Anual" }));
    expect(screen.getByText(/432,10/)).toBeInTheDocument();
  });

  it("mostra erro com tentar de novo", async () => {
    plansApi.mockRejectedValue(new Error("x"));
    renderWithIntl(<PricingMatrix />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(plansApi).toHaveBeenCalledTimes(2));
  });
});

describe("cópia e código", () => {
  const dir = join(__dirname, "..", "..", "..", "messages");
  it.each(readdirSync(dir))("%s: Pricing sem 'mais vendido' nem valor digitado", (file) => {
    const m = JSON.parse(readFileSync(join(dir, file), "utf8")) as { Pricing: unknown };
    const text = JSON.stringify(m.Pricing);
    expect(text).not.toMatch(/mais vendid|best.?seller|más vendid|\d/i);
  });

  it("sem preço digitado no componente", () => {
    expect(readFileSync(join(__dirname, "pricing-matrix.tsx"), "utf8")).not.toMatch(/R\$\s*\d/);
  });
});
