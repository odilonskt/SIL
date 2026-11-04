import { renderToString } from "react-dom/server";

import { renderHook } from "@testing-library/react";

import { useMotionPreferences } from "./motion";

jest.mock("motion/react", () => ({ useReducedMotion: () => true }));

describe("useMotionPreferences", () => {
  it("1º render (servidor/hidratação) devolve false mesmo com a preferência ativa", () => {
    function Probe() {
      return <p>{String(useMotionPreferences().prefersReducedMotion)}</p>;
    }
    expect(renderToString(<Probe />)).toContain("false");
  });

  it("depois de montar honra a preferência", () => {
    const { result } = renderHook(() => useMotionPreferences());
    expect(result.current.prefersReducedMotion).toBe(true);
  });
});
