import { buildCsp } from "./csp";

const API = "https://api.exemplo.test/api/v1";

describe("buildCsp", () => {
  const prod = buildCsp("abc123", { isDev: false, apiOrigin: API });

  it("traz as diretivas obrigatórias em produção", () => {
    for (const d of [
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "upgrade-insecure-requests",
      "img-src 'self' data: blob: https: https://api.exemplo.test",
      "'nonce-abc123'",
    ]) {
      expect(prod).toContain(d);
    }
  });

  it("não permite unsafe-inline em script-src nem unsafe-eval em produção", () => {
    const script = prod.split("; ").find((d) => d.startsWith("script-src")) ?? "";
    expect(script).not.toContain("'unsafe-inline'");
    expect(prod).not.toContain("'unsafe-eval'");
  });

  it("em desenvolvimento permite unsafe-eval e omite upgrade-insecure-requests", () => {
    const dev = buildCsp("n", { isDev: true, apiOrigin: "http://localhost:3001" });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });

  it("connect-src só tem a origem da API", () => {
    expect(prod.split("; ")).toContain("connect-src 'self' https://api.exemplo.test");
  });

  it("sem Clarity não libera domínio de terceiro; com Clarity, só os domínios oficiais dele", () => {
    expect(prod).not.toContain("clarity.ms");
    const withClarity = buildCsp("abc123", { isDev: false, apiOrigin: API, clarity: true });
    const directives = withClarity.split("; ");
    expect(directives).toContain(
      "connect-src 'self' https://api.exemplo.test https://*.clarity.ms https://c.bing.com"
    );
    expect(directives.find((d) => d.startsWith("script-src"))).toContain("https://*.clarity.ms");
    expect(withClarity).not.toContain("'unsafe-inline' https://*.clarity.ms");
  });

  it("com o Google Analytics, libera os domínios dele no script e na conexão", () => {
    const ga = buildCsp("abc123", { isDev: false, apiOrigin: API, googleAnalytics: true });
    const directives = ga.split("; ");
    for (const name of ["script-src", "connect-src"]) {
      expect(directives.find((d) => d.startsWith(name))).toContain(
        "https://*.google-analytics.com"
      );
    }
  });

  it("domínios do Google só com o ID do Google Ads configurado", () => {
    expect(prod).not.toContain("google");
    const ads = buildCsp("abc123", { isDev: false, apiOrigin: API, googleAds: true });
    const directives = ads.split("; ");
    expect(directives).toContain("frame-src 'self' https://www.googletagmanager.com");
    expect(directives.find((d) => d.startsWith("connect-src"))).toContain(
      "https://www.googleadservices.com"
    );
    expect(directives.find((d) => d.startsWith("script-src"))).not.toContain("'unsafe-inline'");
  });
});
