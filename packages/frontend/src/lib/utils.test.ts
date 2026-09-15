import { cn } from "./utils";

describe("cn", () => {
  it("junta classes simples", () => {
    expect(cn("a", "b")).toBe("a b");
  });

  it("ignora valores falsy (condicionais comuns em JSX)", () => {
    expect(cn("a", false, undefined, null, "b")).toBe("a b");
  });

  it("resolve classes Tailwind conflitantes mantendo a última (tailwind-merge)", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });
});
