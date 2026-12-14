import {
  checkPasswordStrength,
  getPasswordStrengthColor,
  getPasswordStrengthLabel,
  passwordRequirements,
} from "./password-strength";

describe("checkPasswordStrength", () => {
  it.each([
    ["", 0],
    ["abc", 20],
    ["ABC", 20],
    ["123", 20],
    ["!@#", 20],
    ["abcdefghij", 40],
    ["Ab1", 60],
    ["Abcdefghi1", 80],
    ["Senha@123", 60], // 9 caracteres: abaixo do mínimo da API, nunca "Forte"
    ["Senha@12345", 100],
  ])("pontua %p com %i", (password, score) => {
    expect(checkPasswordStrength(password)).toBe(score);
  });

  it("vale 20 pontos por critério, no máximo 100", () => {
    expect(checkPasswordStrength("Abcdefgh1!")).toBe(100);
    expect(checkPasswordStrength(`Abcdefgh1!${"x".repeat(50)}`)).toBe(100);
  });

  it("aceita só os especiais !@#$%^&*", () => {
    expect(checkPasswordStrength("abcdefghij-")).toBe(40);
    expect(checkPasswordStrength("abcdefghij*")).toBe(60);
  });
});

describe("getPasswordStrengthLabel", () => {
  it.each([
    [0, "Fraca"],
    [39, "Fraca"],
    [40, "Média"],
    [79, "Média"],
    [80, "Forte"],
    [100, "Forte"],
  ])("rotula %i como %s", (score, label) => {
    expect(getPasswordStrengthLabel(score)).toBe(label);
  });
});

describe("getPasswordStrengthColor", () => {
  it.each([
    [0, "bg-destructive"],
    [39, "bg-destructive"],
    [40, "bg-warning"],
    [79, "bg-warning"],
    [80, "bg-success"],
    [100, "bg-success"],
  ])("usa a classe do nível para %i", (score, className) => {
    expect(getPasswordStrengthColor(score)).toBe(className);
  });
});

describe("passwordRequirements", () => {
  it("lista os cinco requisitos, na ordem exibida", () => {
    expect(passwordRequirements).toEqual([
      { id: "length", label: "Pelo menos 10 caracteres" },
      { id: "uppercase", label: "Pelo menos uma letra maiúscula" },
      { id: "lowercase", label: "Pelo menos uma letra minúscula" },
      { id: "number", label: "Pelo menos um número" },
      { id: "special", label: "Pelo menos um caractere especial" },
    ]);
  });
});
