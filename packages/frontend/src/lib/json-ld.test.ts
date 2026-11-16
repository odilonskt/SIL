import { serializeJsonLd } from "./json-ld";

describe("serializeJsonLd", () => {
  it("escapa o < para nenhum texto fechar a tag script", () => {
    const out = serializeJsonLd({ name: "</script><img src=x onerror=alert(1)>" });
    expect(out).not.toContain("<");
    expect(out).toContain("\\u003c/script>");
  });

  it("continua sendo JSON válido e devolve o texto original ao ser lido", () => {
    const original = { name: "a </script> b", n: 1 };
    expect(JSON.parse(serializeJsonLd(original))).toEqual(original);
  });
});
