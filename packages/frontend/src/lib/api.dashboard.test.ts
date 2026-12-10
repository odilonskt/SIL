import api, {
  getAutomationPipelineSummary,
  getClicksByMarketplace,
  getMyActivity,
  getSalesPosts,
  getTopProducts,
  getUserStats,
} from "./api";

describe("cliente tipado do dashboard", () => {
  let get: jest.SpyInstance;
  beforeEach(() => {
    get = jest.spyOn(api, "get").mockResolvedValue({ data: "payload" });
  });
  afterEach(() => get.mockRestore());

  it.each([
    ["getUserStats", () => getUserStats(), "/analytics/stats", { params: { days: undefined } }],
    ["getClicksByMarketplace", () => getClicksByMarketplace(), "/analytics/clicks-by-marketplace", { params: { days: undefined } }],
    ["getTopProducts", () => getTopProducts(), "/analytics/top-products", { params: { days: undefined } }],
    [
      "getAutomationPipelineSummary",
      () => getAutomationPipelineSummary(),
      "/automation/pipeline-summary",
    ],
    ["getSalesPosts", () => getSalesPosts(), "/automation/posts"],
  ])("%s chama a rota certa e devolve data", async (_n, call, url) => {
    await expect(call()).resolves.toBe("payload");
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(url);
  });

  it("getMyActivity envia page e limit", async () => {
    await expect(getMyActivity(2, 10)).resolves.toBe("payload");
    expect(get).toHaveBeenCalledWith("/activity/me", { params: { page: 2, limit: 10 } });
  });
});
