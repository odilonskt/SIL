/** @jest-environment node */
import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { GET } from "./route";

const ORIGIN = "https://api.example.test";

describe("GET /healthz", () => {
  afterEach(() => {
    delete process.env.SIL_API_ORIGIN;
    jest.restoreAllMocks();
  });

  it("200 quando a API responde", async () => {
    process.env.SIL_API_ORIGIN = ORIGIN;
    const spy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("{}", { status: 200 }));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", front: "ok", api: "ok" });
    expect(spy).toHaveBeenCalledWith(`${ORIGIN}/api/v1/status`, expect.anything());
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("503 quando a API cai ou demora", async () => {
    process.env.SIL_API_ORIGIN = ORIGIN;
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("timeout"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", front: "ok", api: "down" });
  });

  it("200 sem origem configurada (dev), sem chamar a rede", async () => {
    const spy = jest.spyOn(globalThis, "fetch");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", front: "ok", api: "unconfigured" });
    expect(spy).not.toHaveBeenCalled();
  });
});
