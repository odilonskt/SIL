import { render, waitFor } from "@testing-library/react";

import { getClicksByMarketplace, getTopProducts, getUserStats } from "@/lib/api";

import { AnalyticsProvider } from "./analytics-provider";

jest.mock("@/lib/api", () => ({
  getUserStats: jest.fn(),
  getClicksByMarketplace: jest.fn(),
  getTopProducts: jest.fn(),
}));

const stats = getUserStats as jest.Mock;
const clicks = getClicksByMarketplace as jest.Mock;
const top = getTopProducts as jest.Mock;

describe("AnalyticsProvider com período", () => {
  beforeEach(() => {
    stats.mockResolvedValue({});
    clicks.mockResolvedValue([]);
    top.mockResolvedValue([]);
  });
  afterEach(() => jest.resetAllMocks());

  it("busca com `days` e busca de novo ao mudar o período (o filtro é do backend)", async () => {
    const { rerender } = render(
      <AnalyticsProvider days={30}>
        <span>filho</span>
      </AnalyticsProvider>
    );
    await waitFor(() => expect(stats).toHaveBeenCalledWith(30));
    expect(clicks).toHaveBeenCalledWith(30);
    expect(top).toHaveBeenCalledWith(30);

    rerender(
      <AnalyticsProvider days={7}>
        <span>filho</span>
      </AnalyticsProvider>
    );
    await waitFor(() => expect(stats).toHaveBeenLastCalledWith(7));

    rerender(
      <AnalyticsProvider>
        <span>filho</span>
      </AnalyticsProvider>
    );
    await waitFor(() => expect(stats).toHaveBeenLastCalledWith(undefined));
  });
});
