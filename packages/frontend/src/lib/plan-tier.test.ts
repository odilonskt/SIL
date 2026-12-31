import { isExpiringSoon, parsePlanTier, savePlanChoice, takePlanChoice } from "./plan-tier";

describe("parsePlanTier", () => {
  it("aceita tiers pagos e ignora o resto", () => {
    expect(parsePlanTier("PRO")).toBe("PRO");
    for (const bad of ["pro", "FREE", "ADMIN", "", undefined, ["PRO"], "PRO&x=1"]) {
      expect(parsePlanTier(bad)).toBeNull();
    }
  });
});

describe("escolha de plano", () => {
  it("atravessa o cadastro com o ciclo e é lida uma vez só", () => {
    savePlanChoice("PRO", "YEARLY");
    expect(takePlanChoice()).toBe("/settings/billing?plan=PRO&cycle=YEARLY");
    expect(takePlanChoice()).toBeNull();

    localStorage.setItem("sil.planChoice", "ADMIN:YEARLY");
    expect(takePlanChoice()).toBeNull();
  });

  it("isExpiringSoon: 7 dias ou menos, inclusive vencido", () => {
    const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    expect([days(-1), days(6), days(8), null].map(isExpiringSoon)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
