import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import type { Plan } from "@/components/settings/types";
import { getPlans, trackFunnelStep } from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { PricingMatrix, buildRows, plansForCycle } from "./pricing-matrix";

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
  recommended: true,
  apiEnabled: true,
  maxAffiliateLinksPerMonth: null,
};
const proYear: Plan = {
  ...pro,
  id: "pro-y",
  billingCycle: "YEARLY",
  priceInCents: 43210,
  yearlySavingsPercent: 16,
};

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

  it("bots prontos e monitor só viram linha quando algum plano comparado inclui", () => {
    const none = [base, pro].map((p) => ({ ...p, maxActiveBots: 0, maxMonitors: 0 }));
    expect(buildRows(none).map((r) => r.key)).not.toContain("readyBots");
    expect(buildRows(none).map((r) => r.key)).not.toContain("groupMonitor");

    const rows = buildRows([none[0], { ...none[1], maxActiveBots: 5, maxMonitors: 1 }]);
    expect(rows.find((r) => r.key === "readyBots")?.cells).toEqual([
      { kind: "bool", value: false },
      { kind: "limit", value: 5 },
    ]);
    expect(rows.find((r) => r.key === "groupMonitor")?.cells).toEqual([
      { kind: "bool", value: false },
      { kind: "bool", value: true },
    ]);
  });

  it("card mostra o que está incluído, o que não está e o aviso único de marketplaces", async () => {
    const withMode = [base, pro].map((p) => ({ ...p, automaticModeEnabled: p.tier === "PRO" }));
    plansApi.mockResolvedValue(withMode);
    renderWithIntl(<PricingMatrix />);
    const card = async (name: string) =>
      (await screen.findByRole("heading", { name })).closest("li")!;
    expect(await card("Plano Grátis")).toHaveTextContent("Não incluído: Modo automático");
    expect(await card("Plano Profissional")).toHaveTextContent("Incluído: Modo automático");
    expect(screen.getAllByText(/integração oficial/)).toHaveLength(1);
  });

  it("plano por grupos fica na própria seção e diz quantos grupos", async () => {
    const start: Plan = {
      ...pro,
      id: "g",
      tier: "GRUPOS_START",
      name: "Start",
      recommended: false,
      activeGroups: 1,
    };
    plansApi.mockResolvedValue([base, pro, start]);
    renderWithIntl(<PricingMatrix />);
    const section = await screen.findByRole("region", { name: "Por grupos de WhatsApp" });
    expect(section).toHaveTextContent("Plano Start");
    expect(section).toHaveTextContent("1 grupo ativo");
    expect(section).not.toHaveTextContent("Plano Profissional");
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

    expect(await screen.findByRole("link", { name: "Escolher Profissional" })).toHaveAttribute(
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
    fireEvent.click(screen.getByRole("link", { name: "Escolher Profissional" }));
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

    const free = (await screen.findByRole("heading", { name: "Plano Grátis" })).closest("li")!;
    expect(free).toHaveTextContent("Publicações por mês: 7");
    expect(free).toHaveTextContent("Não incluído: Acesso à API");
    expect(screen.getByText(/Links por mês: Ilimitado/)).toBeInTheDocument();
    expect(screen.getByText("Recomendado")).toBeInTheDocument();
    expect(screen.queryByText(/mais vendido/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Começar grátis" })).toHaveAttribute(
      "href",
      "/register"
    );
    expect(screen.getByRole("link", { name: "Escolher Profissional" })).toHaveAttribute(
      "href",
      "/register?plan=PRO"
    );
    expect(screen.getByText(/43,21/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Anual (até -16%)" }));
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
