import { renderHook } from "@testing-library/react";

import { useLatestRequest } from "./use-latest-request";

describe("useLatestRequest", () => {
  it("devolve um controller novo e ainda ativo a cada chamada", () => {
    const { result } = renderHook(() => useLatestRequest());
    const first = result.current();
    const second = result.current();
    expect(second).not.toBe(first);
    expect(second.signal.aborted).toBe(false);
  });

  it("aborta a requisição anterior quando começa outra", () => {
    const { result } = renderHook(() => useLatestRequest());
    const first = result.current();
    expect(first.signal.aborted).toBe(false);

    const second = result.current();
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
  });

  it("aborta a última requisição ao desmontar", () => {
    const { result, unmount } = renderHook(() => useLatestRequest());
    const controller = result.current();
    unmount();
    expect(controller.signal.aborted).toBe(true);
  });

  it("mantém a mesma função entre renders (seguro como dependência de useCallback)", () => {
    const { result, rerender } = renderHook(() => useLatestRequest());
    const before = result.current;
    rerender();
    expect(result.current).toBe(before);
  });
});
