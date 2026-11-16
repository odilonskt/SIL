import { buildLlmsTxt } from "./llms";

describe("buildLlmsTxt", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = "https://exemplo.com.br";
  });

  const build = () =>
    buildLlmsTxt({
      docs: [
        { title: "Primeiros passos", url: "/docs/primeiros-passos", description: "Comece aqui" },
      ],
      posts: [{ title: "Post um", url: "/blog/post-um" }],
    });

  it("segue o formato llms.txt: H1, resumo em citação e seções com links absolutos", () => {
    const out = build();
    expect(out.startsWith("# SIL\n\n> ")).toBe(true);
    expect(out).toContain("- [Primeiros passos](https://exemplo.com.br/docs/primeiros-passos): Comece aqui");
    expect(out).toContain("- [Post um](https://exemplo.com.br/blog/post-um)");
    expect(out).toContain("- [Preços](https://exemplo.com.br/precos)");
  });

  it("declara o limite de APIs oficiais e não cita preço, nota nem número de clientes", () => {
    const out = build();
    expect(out).toContain("APIs oficiais");
    expect(out).not.toMatch(/R\$|US\$|\d+ ?(mil )?(clientes|usuários)|★|nota \d/i);
  });
});
