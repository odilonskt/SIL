import { getOAuthUrl } from "./api";

describe("getOAuthUrl", () => {
  it("monta a URL de autorização OAuth pro provedor informado", () => {
    expect(getOAuthUrl("google")).toMatch(/\/api\/v1\/auth\/google$/);
    expect(getOAuthUrl("microsoft")).toMatch(/\/api\/v1\/auth\/microsoft$/);
    expect(getOAuthUrl("meta")).toMatch(/\/api\/v1\/auth\/meta$/);
  });
});
