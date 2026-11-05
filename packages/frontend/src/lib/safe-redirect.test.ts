import { safeExternalRedirect, safeRedirect } from "./safe-redirect";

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
