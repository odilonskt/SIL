/** @jest-environment node */
import { NextRequest } from "next/server";

import { proxy } from "./proxy";

// eslint-disable-next-line sonarjs/no-hardcoded-ip
const BR_IP = "200.160.2.3";
// eslint-disable-next-line sonarjs/no-hardcoded-ip
const JP_IP = "133.1.1.1";
const env = process.env as Record<string, string | undefined>;
const saved = { ...env };

function req(headers: Record<string, string> = {}) {
  return new NextRequest("http://127.0.0.1:3000/login", { headers });
}

afterEach(() => {
  for (const k of ["TRUST_PROXY_HEADERS", "NODE_ENV", "NEXT_PUBLIC_API_URL"]) {
    if (saved[k] === undefined) {
      delete env[k];
    } else {
      env[k] = saved[k];
    }
  }
});

describe("proxy", () => {
  it("define NEXT_LOCALE=pt por IP brasileiro com TRUST_PROXY_HEADERS=true", async () => {
    env.TRUST_PROXY_HEADERS = "true";
    const res = await proxy(req({ "x-real-ip": BR_IP }));
    expect(res.cookies.get("NEXT_LOCALE")?.value).toBe("pt");
  });

  it("ignora X-Real-IP sem TRUST_PROXY_HEADERS", async () => {
    delete env.TRUST_PROXY_HEADERS;
    expect((await proxy(req({ "x-real-ip": BR_IP }))).cookies.get("NEXT_LOCALE")).toBeUndefined();
    expect((await proxy(req({ "x-real-ip": JP_IP }))).cookies.get("NEXT_LOCALE")).toBeUndefined();
  });

  it("não altera quando já existe cookie de idioma", async () => {
    env.TRUST_PROXY_HEADERS = "true";
    const res = await proxy(req({ "x-real-ip": BR_IP, cookie: "NEXT_LOCALE=en" }));
    expect(res.cookies.get("NEXT_LOCALE")).toBeUndefined();
  });

  it("cookie com Secure, SameSite=lax e Path=/ em produção", async () => {
    env.NODE_ENV = "production";
    env.TRUST_PROXY_HEADERS = "true";
    const setCookie = (await proxy(req({ "x-real-ip": BR_IP }))).headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/Secure/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toContain("Path=/");
  });

  it("envia CSP em Report-Only na resposta e x-nonce na requisição", async () => {
    env.NODE_ENV = "production";
    env.NEXT_PUBLIC_API_URL = "https://api.exemplo.test";
    const a = await proxy(req());
    const b = await proxy(req());
    const csp = a.headers.get("content-security-policy-report-only") ?? "";
    expect(csp).toMatch(/script-src [^;]*'nonce-[^']+'/);
    expect(a.headers.get("content-security-policy")).toBeNull();
    // o Next repassa os headers da requisição pelo prefixo x-middleware-request-
    expect(a.headers.get("x-middleware-request-x-nonce")).toBeTruthy();
    expect(a.headers.get("x-middleware-request-x-nonce")).not.toBe(
      b.headers.get("x-middleware-request-x-nonce")
    );
  });
});
