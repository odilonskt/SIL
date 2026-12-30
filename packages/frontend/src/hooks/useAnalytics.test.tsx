import { StrictMode } from "react";

import { act, render, renderHook, screen } from "@testing-library/react";

import { AnalyticsProvider } from "@/hooks/analytics-provider";
import { useAnalytics } from "@/hooks/useAnalytics";
import * as client from "@/lib/api";

jest.mock("@/lib/api", () => ({
  getUserStats: jest.fn(),
  getClicksByMarketplace: jest.fn(),
  getTopProducts: jest.fn(),
}));

const stats = jest.mocked(client.getUserStats);
const clicks = jest.mocked(client.getClicksByMarketplace);
const top = jest.mocked(client.getTopProducts);

const ok = () => {
  stats.mockResolvedValue({ totalLinks: 1, totalClicks: 2, totalCampaigns: 3, activeCampaigns: 4 });
  clicks.mockResolvedValue([{ marketplace: "ml", clickCount: 2 }]);
  top.mockResolvedValue([{ productId: "p1", name: "Fone X", clickCount: 2 }]);
};
const counts = () => [stats, clicks, top].map((m) => m.mock.calls.length);

function Probe({ id }: { readonly id: string }) {
  const { stats: s, isLoading } = useAnalytics();
  return <p>{`${id}:${isLoading ? "loading" : (s?.totalLinks ?? "none")}`}</p>;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  ok();
});
afterEach(() => jest.useRealTimers());

describe("AnalyticsProvider / useAnalytics", () => {
  it("3 consumidores: 1 chamada por endpoint na montagem, 2 após 30 s, um só setInterval", async () => {
    const spy = jest.spyOn(global, "setInterval");
    render(
      <AnalyticsProvider>
        <Probe id="a" />
        <Probe id="b" />
        <Probe id="c" />
      </AnalyticsProvider>
    );
    expect(screen.getByText("a:loading")).toBeInTheDocument();
    await act(async () => {});
    expect(counts()).toEqual([1, 1, 1]);
    expect(screen.getByText("c:1")).toBeInTheDocument();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });
    expect(counts()).toEqual([2, 2, 2]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("refresh periódico não volta ao esqueleto", async () => {
    render(
      <AnalyticsProvider>
        <Probe id="a" />
      </AnalyticsProvider>
    );
    await act(async () => {});
    stats.mockReturnValue(new Promise(() => {}));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByText("a:1")).toBeInTheDocument();
  });

  it("falha expõe error e retry faz 1 chamada por endpoint", async () => {
    stats.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => useAnalytics(), { wrapper: AnalyticsProvider });
    await act(async () => {});
    expect(result.current.error).toEqual(expect.any(String));
    expect(result.current.error).not.toContain("boom");
    expect(counts()).toEqual([1, 1, 1]);

    await act(async () => {
      await result.current.refetch();
    });
    expect(counts()).toEqual([2, 2, 2]);
    expect(result.current.error).toBeNull();
    expect(result.current.topProducts?.[0].name).toBe("Fone X");
  });

  it("falha só em /stats não marca cliques nem top produtos como erro", async () => {
    stats.mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useAnalytics(), { wrapper: AnalyticsProvider });
    await act(async () => {});
    expect(result.current.error).toBe("load-failed");
    expect(result.current.clicksError).toBeNull();
    expect(result.current.topProductsError).toBeNull();
    expect(result.current.topProducts?.[0].name).toBe("Fone X");
  });

  it("desmontar limpa o intervalo", async () => {
    const { unmount } = render(
      <AnalyticsProvider>
        <Probe id="a" />
      </AnalyticsProvider>
    );
    await act(async () => {});
    unmount();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("desmontar com resposta pendente não aplica nenhum estado ao resolver", async () => {
    let resolveStats: (v: client.UserStats) => void = () => {};
    stats.mockReturnValueOnce(new Promise((r) => (resolveStats = r)));
    // setState em componente desmontado é no-op silencioso: espia os setters para provar que nem são chamados.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const react = require("react") as typeof import("react");
    const realUseState = react.useState;
    let after = false;
    const late: unknown[] = [];
    const spy = jest.spyOn(react, "useState").mockImplementation(((init: unknown) => {
      const [v, set] = realUseState(init as never) as [unknown, (a: unknown) => void];
      return [
        v,
        (a: unknown) => {
          if (after) {
            late.push(a);
          }
          set(a);
        },
      ];
    }) as never);
    const { unmount } = render(
      <AnalyticsProvider>
        <Probe id="a" />
      </AnalyticsProvider>
    );
    unmount();
    after = true;
    await act(async () => {
      resolveStats({ totalLinks: 9, totalClicks: 0, totalCampaigns: 0, activeCampaigns: 0 });
      await Promise.resolve();
    });
    spy.mockRestore();
    expect(stats).toHaveBeenCalledTimes(1);
    expect(late).toEqual([]);
  });

  it("StrictMode: só a segunda montagem aplica estado e há um só intervalo ativo", async () => {
    const spy = jest.spyOn(global, "setInterval");
    const clear = jest.spyOn(global, "clearInterval");
    let resolveFirst: (v: client.UserStats) => void = () => {};
    stats.mockReturnValueOnce(new Promise((r) => (resolveFirst = r)));
    render(
      <StrictMode>
        <AnalyticsProvider>
          <Probe id="a" />
        </AnalyticsProvider>
      </StrictMode>
    );
    await act(async () => {});
    expect(screen.getByText("a:1")).toBeInTheDocument();
    await act(async () => {
      resolveFirst({ totalLinks: 99, totalClicks: 0, totalCampaigns: 0, activeCampaigns: 0 });
      await Promise.resolve();
    });
    expect(screen.getByText("a:1")).toBeInTheDocument();
    expect(spy.mock.calls.length - clear.mock.calls.length).toBe(1);
    spy.mockRestore();
    clear.mockRestore();
  });

  it("resposta fora de ordem: o retry vence o poll antigo", async () => {
    const { result } = renderHook(() => useAnalytics(), { wrapper: AnalyticsProvider });
    await act(async () => {});
    let resolvePoll: (v: client.UserStats) => void = () => {};
    stats.mockReturnValueOnce(new Promise((r) => (resolvePoll = r)));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });
    stats.mockResolvedValueOnce({
      totalLinks: 5,
      totalClicks: 0,
      totalCampaigns: 0,
      activeCampaigns: 0,
    });
    await act(async () => {
      await result.current.refetch();
    });
    await act(async () => {
      resolvePoll({ totalLinks: 77, totalClicks: 0, totalCampaigns: 0, activeCampaigns: 0 });
      await Promise.resolve();
    });
    expect(result.current.stats?.totalLinks).toBe(5);
  });

  it("poll que falha com dados mantém os números e não define error", async () => {
    const { result } = renderHook(() => useAnalytics(), { wrapper: AnalyticsProvider });
    await act(async () => {});
    stats.mockRejectedValueOnce(new Error("x"));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.stats?.totalLinks).toBe(1);
  });

  it("hook fora do provider lança erro claro", () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useAnalytics())).toThrow(/AnalyticsProvider/);
  });
});
