import { slugifyTitle, withSectionIds } from "./legal-sections";

describe("slugifyTitle", () => {
  it("tira número, acento e pontuação", () => {
    expect(slugifyTitle("3. Cadastro e conta")).toBe("cadastro-e-conta");
    expect(slugifyTitle("1. Aceitação dos termos")).toBe("aceitacao-dos-termos");
    expect(slugifyTitle("10) Alterações & Contato!")).toBe("alteracoes-contato");
  });
});

describe("withSectionIds", () => {
  it("gera ids estáveis e desambigua títulos repetidos", () => {
    const result = withSectionIds([
      { title: "1. Dados", paragraphs: [] },
      { title: "2. Dados", paragraphs: [] },
      { title: "3. Outros", paragraphs: [] },
    ]);
    expect(result.map((s) => s.id)).toEqual(["dados", "dados-2", "outros"]);
  });
});
