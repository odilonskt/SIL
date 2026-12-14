import storiesFixture from "@/mocks/canvas/documents/stories.json";

import { CANVAS_TEXT_VARIABLES, fillVariables } from "./variables";

const produto = { titulo: "Fone Bluetooth", preco: "R$ 129,90", loja: "Loja Exemplo" };

describe("fillVariables", () => {
  it("troca as três variáveis do contrato", () => {
    expect(fillVariables("{{titulo}} por {{preco}} na {{loja}}", produto)).toBe(
      "Fone Bluetooth por R$ 129,90 na Loja Exemplo"
    );
  });

  it("troca a mesma variável quando aparece mais de uma vez", () => {
    expect(fillVariables("{{preco}} | {{preco}}", produto)).toBe("R$ 129,90 | R$ 129,90");
  });

  it("deixa variável desconhecida como texto", () => {
    expect(fillVariables("{{titulo}} {{cor}}", produto)).toBe("Fone Bluetooth {{cor}}");
  });

  it("deixa a variável visível quando falta o valor ou ele está vazio", () => {
    expect(fillVariables("{{titulo}} na {{loja}}", { titulo: "Fone" })).toBe("Fone na {{loja}}");
    expect(fillVariables("{{preco}}", { preco: "   " })).toBe("{{preco}}");
  });

  it("não interpreta padrões especiais do replace dentro do valor", () => {
    expect(fillVariables("{{titulo}}", { titulo: "Kit $& $1 $$" })).toBe("Kit $& $1 $$");
  });

  it("não troca variação fora do formato exato", () => {
    expect(fillVariables("{{ titulo }} {{Titulo}} {titulo}", produto)).toBe(
      "{{ titulo }} {{Titulo}} {titulo}"
    );
  });

  it("não altera texto sem variáveis", () => {
    expect(fillVariables("Oferta do dia", produto)).toBe("Oferta do dia");
  });

  it("funciona com o texto da fixture stories", () => {
    const titulo = storiesFixture.layers.find((layer) => layer.id === "titulo");
    expect(fillVariables(titulo?.text ?? "", produto)).toBe("Fone Bluetooth na Loja Exemplo");
  });

  it("a lista de variáveis é a do contrato", () => {
    expect(CANVAS_TEXT_VARIABLES).toEqual(["titulo", "preco", "loja"]);
  });
});
