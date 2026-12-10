import { jsonLdScript } from "./json-ld";

// Montados por código para o arquivo de teste não conter os separadores invisíveis.
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);
const XSS = "</script><img src=x onerror=alert(1)>";

describe("jsonLdScript", () => {
  it("não deixa nenhum <, > ou & cru no texto (a tag <script> nunca fecha)", () => {
    const out = jsonLdScript({ name: XSS, text: "a & b > c" });
    expect(out).not.toMatch(/[<>&]/);
    expect(out.toLowerCase()).not.toContain("</script");
  });

  it("JSON.parse devolve os dados idênticos", () => {
    const data = [{ "@type": "Question", name: XSS, text: "Tom & Jerry <3" }];
    expect(JSON.parse(jsonLdScript(data))).toEqual(data);
  });

  it("escapa U+2028 e U+2029 e continua devolvendo o texto original", () => {
    const text = `linha${LINE_SEPARATOR}outra${PARAGRAPH_SEPARATOR}fim`;
    const out = jsonLdScript({ text });
    expect(out).not.toContain(LINE_SEPARATOR);
    expect(out).not.toContain(PARAGRAPH_SEPARATOR);
    expect((JSON.parse(out) as { text: string }).text).toBe(text);
  });

  it("não mexe em texto sem caractere perigoso", () => {
    const data = { name: "SIL", url: "https://exemplo.com/a?b=1" };
    expect(jsonLdScript(data)).toBe(JSON.stringify(data));
  });
});
