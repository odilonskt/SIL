import { existsSync, readdirSync } from "fs";
import { join, relative } from "path";

function pageDirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return pageDirs(path);
    }
    return entry.name === "page.tsx" ? [dir] : [];
  });
}

describe("skeleton por página", () => {
  it("toda rota com page.tsx tem loading.tsx ao lado (skill skeleton-por-pagina)", () => {
    const missing = pageDirs(__dirname)
      .map((dir) => relative(__dirname, dir).split("\\").join("/"))
      .filter((route) => route !== "")
      .filter((route) => !existsSync(join(__dirname, route, "loading.tsx")));
    expect(missing).toEqual([]);
  });
});
