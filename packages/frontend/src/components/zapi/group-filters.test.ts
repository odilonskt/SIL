import { countGroups, filterGroups } from "./group-filters";
import type { ZapiGroupItem } from "./zapi-types";

const group = (over: Partial<ZapiGroupItem>): ZapiGroupItem => ({
  id: over.name ?? "g",
  name: "Grupo",
  size: 10,
  botIsAdmin: true,
  adminOnlyMessages: true,
  eligible: true,
  alreadyConnected: false,
  problems: [],
  ...over,
});

const GROUPS = [
  group({ name: "Promoções SP", alreadyConnected: true }),
  group({ name: "Ofertas Tech", eligible: false, botIsAdmin: false }),
  group({ name: "Achadinhos" }),
];

describe("group-filters", () => {
  it("conta por situação", () => {
    expect(countGroups(GROUPS)).toEqual({ all: 3, ready: 1, connected: 1, blocked: 1 });
  });

  it("ordena prontos, depois pendentes, depois conectados", () => {
    expect(filterGroups(GROUPS, "all", "").map((g) => g.name)).toEqual([
      "Achadinhos",
      "Ofertas Tech",
      "Promoções SP",
    ]);
  });

  it("filtra por situação", () => {
    expect(filterGroups(GROUPS, "ready", "").map((g) => g.name)).toEqual(["Achadinhos"]);
    expect(filterGroups(GROUPS, "connected", "").map((g) => g.name)).toEqual(["Promoções SP"]);
    expect(filterGroups(GROUPS, "blocked", "").map((g) => g.name)).toEqual(["Ofertas Tech"]);
  });

  it("busca pelo nome sem diferenciar acento nem caixa", () => {
    expect(filterGroups(GROUPS, "all", "  promocoes ").map((g) => g.name)).toEqual([
      "Promoções SP",
    ]);
    expect(filterGroups(GROUPS, "ready", "tech")).toEqual([]);
  });
});
