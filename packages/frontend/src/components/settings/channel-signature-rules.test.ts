import { buildSignaturePreview, validateSignature } from "./channel-signature-rules";

const ok = {
  brandName: "Loja da Ana",
  brandLink: "https://t.me/loja_da_ana",
  body: "Ofertas todo dia",
};

describe("validateSignature", () => {
  it("aceita marca completa", () => {
    expect(validateSignature(ok)).toEqual({});
  });

  it("aceita nome e link vazios (só o rodapé é obrigatório)", () => {
    expect(validateSignature({ brandName: "", brandLink: "", body: "Oi" })).toEqual({});
  });

  it("exige o rodapé", () => {
    expect(validateSignature({ ...ok, body: "  " }).body).toBe("required");
  });

  it("limita nome (60), link (200) e rodapé (300)", () => {
    expect(validateSignature({ ...ok, brandName: "a".repeat(61) }).brandName).toBe("tooLong");
    expect(validateSignature({ ...ok, brandName: "a".repeat(60) }).brandName).toBeUndefined();
    expect(
      validateSignature({ ...ok, brandLink: `https://x.co/${"a".repeat(200)}` }).brandLink
    ).toBe("linkInvalid");
    expect(validateSignature({ ...ok, body: "a".repeat(301) }).body).toBe("tooLong");
    expect(validateSignature({ ...ok, body: "a".repeat(300) }).body).toBeUndefined();
  });

  it.each([
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- caso negativo: http deve ser recusado
    ["http://t.me/x", "protocolo http"],
    ["t.me/x", "sem protocolo"],
    ["https://t.me/a b", "com espaço"],
    ["https://user:pw@t.me/x", "com credencial"],
  ])("recusa link %s (%s)", (brandLink) => {
    expect(validateSignature({ ...ok, brandLink }).brandLink).toMatch(
      /linkInvalid|linkCredentials/
    );
  });

  it("recusa credencial no link com código próprio", () => {
    expect(validateSignature({ ...ok, brandLink: "https://u:p@t.me/x" }).brandLink).toBe(
      "linkCredentials"
    );
  });

  it.each(["*negrito*", "a_b", "~x~", "`c`", "<b>", "[a](b)"])(
    "recusa formatação %s no nome e no rodapé",
    (value) => {
      expect(validateSignature({ ...ok, brandName: value }).brandName).toBe("formatting");
      expect(validateSignature({ ...ok, body: value }).body).toBe("formatting");
    }
  );

  it.each([
    ["nome", { brandName: "Loja\u202Eana" }, "brandName"],
    ["nome", { brandName: "Lo\u200Bja" }, "brandName"],
    ["rodapé", { body: "oi\u200F" }, "body"],
    ["link", { brandLink: "https://loja.com/\u200Ba" }, "brandLink"],
  ])("recusa caractere invisível/bidi no %s", (_campo, extra, key) => {
    expect(
      validateSignature({ ...ok, ...extra })[key as "brandName" | "body" | "brandLink"]
    ).toBeDefined();
  });

  it("aceita emoji composto (ZWJ) no nome", () => {
    expect(
      validateSignature({ ...ok, brandName: "Família 👨\u200D👩\u200D👧" }).brandName
    ).toBeUndefined();
  });

  it("recusa quebra de linha no nome, mas aceita no rodapé", () => {
    expect(validateSignature({ ...ok, brandName: "a\nb" }).brandName).toBe("control");
    expect(validateSignature({ ...ok, body: "linha 1\nlinha 2" }).body).toBeUndefined();
  });

  it.each(["{link}", "{preco}", "{preco_original}", "{desconto}"])(
    "recusa a variável %s no rodapé",
    (variable) => {
      expect(validateSignature({ ...ok, body: `Compre ${variable}` }).body).toBe(
        "forbiddenVariable"
      );
    }
  );
});

describe("buildSignaturePreview", () => {
  it("junta nome, link e rodapé, pulando o que está vazio", () => {
    expect(buildSignaturePreview(ok)).toBe(
      "Loja da Ana\nhttps://t.me/loja_da_ana\nOfertas todo dia"
    );
    expect(buildSignaturePreview({ brandName: "", brandLink: " ", body: "Só rodapé" })).toBe(
      "Só rodapé"
    );
  });
});
