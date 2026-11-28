import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, screen, waitFor } from "@testing-library/react";

import type { Plan } from "@/components/settings/types";
import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { PricingMatrix, buildRows, plansForCycle, yearlySavingsPercent } from "./pricing-matrix";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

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
    (api.get as jest.Mock).mockResolvedValue({ data: withMode });
    renderWithIntl(<PricingMatrix />);
    const labels = await screen.findAllByText("Modo automático", { selector: "dt" });
    expect(labels).toHaveLength(2);
    const values = labels.map((dt) => dt.parentElement!.querySelector("dd"));
    expect(values[0]).toHaveTextContent("Não incluído");
    expect(values[1]).toHaveTextContent("Incluído");
    expect(screen.getAllByText("Marketplaces", { selector: "dt" })).toHaveLength(2);
  });
});

describe("PricingMatrix", () => {
  afterEach(() => jest.resetAllMocks());

  it("lê valores da API: nulo = Ilimitado, falso = Não incluído, CTA por plano", async () => {
    (api.get as jest.Mock).mockResolvedValue({ data: [base, pro, proYear] });
    renderWithIntl(<PricingMatrix />);

    expect((await screen.findAllByText("7", { selector: "dd" })).length).toBeGreaterThan(0);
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
    (api.get as jest.Mock).mockRejectedValue(new Error("x"));
    renderWithIntl(<PricingMatrix />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });
});

describe("cópia e código", () => {
  const dir = join(__dirname, "..", "..", "..", "messages");
  it.each(readdirSync(dir))("%s: Pricing sem 'mais vendido' nem valor digitado", (file) => {
    const m = JSON.parse(readFileSync(join(dir, file), "utf8"));
    const text = JSON.stringify(m.Pricing);
    expect(text).not.toMatch(/mais vendid|best.?seller|más vendid|\d/i);
  });

  it("sem preço digitado no componente", () => {
    expect(readFileSync(join(__dirname, "pricing-matrix.tsx"), "utf8")).not.toMatch(/R\$\s*\d/);
  });
});
