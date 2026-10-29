import { buttonVariants } from "./button";

const variants = ["default", "destructive", "outline", "secondary", "ghost", "link"] as const;
const sizes = ["default", "sm", "lg", "icon"] as const;

describe("buttonVariants", () => {
  it.each(variants.flatMap((v) => sizes.map((s) => [v, s] as const)))(
    "%s/%s sem pílula, escala nem transition-all",
    (variant, size) => {
      const cls = buttonVariants({ variant, size });
      expect(cls).not.toContain("rounded-full");
      expect(cls).not.toContain("active:scale");
      expect(cls).not.toContain("transition-all");
      expect(cls).toContain("transition-colors");
    }
  );

  it("mantém alvo de toque de 44 px", () => {
    for (const size of ["default", "sm", "icon"] as const) {
      expect(buttonVariants({ size })).toContain("pointer-coarse:h-11");
    }
  });
});
