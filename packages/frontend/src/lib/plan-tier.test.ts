import { parsePlanTier } from "./plan-tier";

describe("parsePlanTier", () => {
  it("aceita tiers pagos e ignora o resto", () => {
    expect(parsePlanTier("PRO")).toBe("PRO");
    for (const bad of ["pro", "FREE", "ADMIN", "", undefined, ["PRO"], "PRO&x=1"]) {
      expect(parsePlanTier(bad)).toBeNull();
    }
  });
});
