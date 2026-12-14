/** @jest-environment node */
import { toApiRequest, withSilProxyHeaders } from "./sil-proxy-headers";

const SECRET = "segredo-de-teste-0123456789abcdef0123";
const make = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://sil.exemplo.test${path}`, { headers });

describe("withSilProxyHeaders", () => {
  it("rota da API: envia segredo e o IP de cf-connecting-ip", () => {
    const out = withSilProxyHeaders(
      make("/api/v1/auth/login", { "cf-connecting-ip": "203.0.113.7" }),
      SECRET
    );
    expect(out.headers.get("x-sil-proxy-secret")).toBe(SECRET);
    expect(out.headers.get("x-sil-client-ip")).toBe("203.0.113.7");
  });

  it("uploads também recebem os headers", () => {
    const out = withSilProxyHeaders(
      make("/uploads/a.png", { "cf-connecting-ip": "203.0.113.7" }),
      SECRET
    );
    expect(out.headers.get("x-sil-client-ip")).toBe("203.0.113.7");
  });

  it("remove x-sil-* forjado pelo navegador, com ou sem segredo configurado", () => {
    // eslint-disable-next-line sonarjs/no-hardcoded-ip
    const forged = { "x-sil-client-ip": "1.2.3.4", "x-sil-proxy-secret": "x", "X-Sil-Outro": "y" };
    for (const secret of [SECRET, undefined]) {
      const out = withSilProxyHeaders(
        make("/api/v1/x", { ...forged, "cf-connecting-ip": "203.0.113.7" }),
        secret
      );
      expect(out.headers.get("x-sil-outro")).toBeNull();
      expect(out.headers.get("x-sil-client-ip")).toBe(secret ? "203.0.113.7" : null);
      expect(out.headers.get("x-sil-proxy-secret")).toBe(secret ?? null);
    }
  });

  it("páginas do site não recebem o segredo", () => {
    const out = withSilProxyHeaders(
      make("/dashboard", { "cf-connecting-ip": "203.0.113.7" }),
      SECRET
    );
    expect(out.headers.get("x-sil-proxy-secret")).toBeNull();
  });

  it("sem segredo ou sem cf-connecting-ip: não envia nada", () => {
    expect(
      withSilProxyHeaders(
        make("/api/v1/x", { "cf-connecting-ip": "203.0.113.7" }),
        undefined
      ).headers.get("x-sil-client-ip")
    ).toBeNull();
    expect(
      withSilProxyHeaders(make("/api/v1/x"), SECRET).headers.get("x-sil-proxy-secret")
    ).toBeNull();
  });
});

describe("toApiRequest", () => {
  const API = "https://api.exemplo.test";

  it("rota da API vai ao backend com caminho e query", () => {
    const out = toApiRequest(make("/api/v1/auth/google?x=1"), API);
    expect(out?.url).toBe("https://api.exemplo.test/api/v1/auth/google?x=1");
  });

  it("uploads também; páginas e API_ORIGIN vazia ficam com o Next", () => {
    expect(toApiRequest(make("/uploads/a.png"), API)?.url).toBe(
      "https://api.exemplo.test/uploads/a.png"
    );
    expect(toApiRequest(make("/login"), API)).toBeNull();
    expect(toApiRequest(make("/api/v1/x"), undefined)).toBeNull();
  });
});
