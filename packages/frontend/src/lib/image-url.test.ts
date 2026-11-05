import { safeImageUrl } from "./image-url";

describe("safeImageUrl", () => {
  it.each([
    "http://x.test/a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "ftp://x.test/a.png",
    "httpfoo",
    "//x.test/a.png",
  ])("descarta %s", (url) => {
    expect(safeImageUrl(url)).toBeUndefined();
  });

  it("aceita https e descarta vazio", () => {
    expect(safeImageUrl("https://x.test/a.png")).toBe("https://x.test/a.png");
    expect(safeImageUrl(null)).toBeUndefined();
    expect(safeImageUrl("")).toBeUndefined();
  });
});
