import { existsSync, readdirSync } from "fs";
import { join, relative } from "path";

/** Rotas cujo conteúdo vem de outra biblioteca (Fumadocs) e que cuida do próprio carregamento. */
const EXEMPT = new Set(["docs/[[...slug]]"]);

function pageDirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageDirs(path);
    return entry.name === "page.tsx" ? [dir] : [];
  });
}

describe("skeleton por página", () => {
  it("toda rota com page.tsx tem loading.tsx ao lado (skill skeleton-por-pagina)", () => {
    const missing = pageDirs(__dirname)
      .map((dir) => relative(__dirname, dir).split("\\").join("/"))
      .filter((route) => route !== "" && !EXEMPT.has(route))
      .filter((route) => !existsSync(join(__dirname, route, "loading.tsx")));
    expect(missing).toEqual([]);
  });
});
