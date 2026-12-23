import { cn } from "@/lib/utils";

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

  it("interação: cor em 150 ms ease-out, 1 px ao pressionar e nada com movimento reduzido", () => {
    const cls = buttonVariants();
    expect(cls).toContain("duration-150");
    expect(cls).toContain("ease-out");
    expect(cls).toContain("active:translate-y-px");
    expect(cls).toContain("motion-reduce:transition-none");
    expect(cls).toContain("motion-reduce:active:translate-y-0");
  });

  it("relevo: preenchido eleva e afunda; ghost/link planos; desabilitado sem sombra e substituível", () => {
    const cls = buttonVariants();
    expect(cls).toContain("shadow-raised");
    expect(cls).toContain("active:shadow-pressed");
    expect(cls).toContain("disabled:shadow-none");
    expect(cls).toContain("focus-visible:ring-2");
    expect(buttonVariants({ variant: "ghost" })).not.toContain("shadow-raised");
    expect(buttonVariants({ variant: "link" })).not.toContain("shadow-raised");
    expect(cn(cls, "shadow-none").split(" ")).not.toContain("shadow-raised");
  });

  it("mantém alvo de toque de 44 px", () => {
    for (const size of ["default", "sm", "icon"] as const) {
      expect(buttonVariants({ size })).toContain("pointer-coarse:h-11");
    }
  });
});
