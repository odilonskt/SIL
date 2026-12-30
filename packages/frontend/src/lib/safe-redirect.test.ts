import { safeCheckoutUrl, safeExternalRedirect, safeHttpsUrl, safeRedirect } from "./safe-redirect";

describe("safeRedirect", () => {
  it.each([
    "https://evil.test",
    "//evil.test",
    String.raw`/\evil.test`,
    "javascript:alert(1)",
    "/%0d%0a/evil.test",
    "",
    undefined,
  ])("recusa %s", (value) => {
    expect(safeRedirect(value)).toBe("/dashboard");
  });

  it("aceita caminho interno", () => {
    expect(safeRedirect("/products?search=a")).toBe("/products?search=a");
  });
});

describe("safeExternalRedirect", () => {
  it("só aceita https", () => {
    expect(safeExternalRedirect("https://pay.test/x")).toBe("https://pay.test/x");
    expect(safeExternalRedirect("http://pay.test/x")).toBe("/dashboard");
    expect(safeExternalRedirect("javascript:alert(1)")).toBe("/dashboard");
    expect(safeExternalRedirect("")).toBe("/dashboard");
  });
});

describe("safeHttpsUrl", () => {
  it.each([
    "javascript:alert(1)",
    "data:text/html,x",
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- fixture negativo: http deve ser recusado
    "http://wa.me/1",
    "/relativo",
    "",
    undefined,
    null,
  ])("recusa %s", (value) => {
    expect(safeHttpsUrl(value)).toBeNull();
  });

  it("aceita https e respeita a lista de hosts", () => {
    expect(safeHttpsUrl("https://cdn.test/a.png")).toBe("https://cdn.test/a.png");
    expect(safeHttpsUrl("https://wa.me/55?text=oi", ["wa.me"])).toBe("https://wa.me/55?text=oi");
    expect(safeHttpsUrl("https://evil.test/wa.me", ["wa.me"])).toBeNull();
    expect(safeHttpsUrl("https://wa.me.evil.test/", ["wa.me"])).toBeNull();
    expect(safeHttpsUrl("https://wa.me@evil.test/", ["wa.me"])).toBeNull();
    expect(safeHttpsUrl("https://WA.ME/55", ["wa.me"])).toBe("https://WA.ME/55");
    expect(safeHttpsUrl("https://wa.me./55", ["wa.me"])).toBeNull();
  });
});

describe("safeCheckoutUrl", () => {
  it("só aceita o checkout do Mercado Pago em https", () => {
    for (const ok of [
      "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1",
      "https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=1",
    ]) {
      expect(safeCheckoutUrl(ok)).toBe(ok);
    }
    for (const bad of [
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- é o caso recusado
      "http://www.mercadopago.com.br/x",
      "https://mercadopago.com.br.evil.test/x",
      "https://www.mercadopago.com.br@evil.test/x",
      "",
    ]) {
      expect(safeCheckoutUrl(bad)).toBeNull();
    }
  });
});
