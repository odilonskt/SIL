import { maskSecret } from "./mask-secret";

describe("maskSecret", () => {
  it("mostra só os 4 últimos caracteres de chaves longas", () => {
    expect(maskSecret(" 123456:ABCDEFGHIJ-wxyz ")).toBe("••••wxyz");
  });

  it("não revela nada de chaves curtas", () => {
    expect(maskSecret("abc12345")).toBe("••••");
  });
});
