import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Estrutura para ser citável (docs/GEO.md): resposta logo no começo e perguntas frequentes. */
const DIR = join(process.cwd(), "content/blog");

describe("posts do blog", () => {
  it.each(readdirSync(DIR).filter((file) => file.endsWith(".mdx")))("%s", (file) => {
    const [, frontmatter, body] = readFileSync(join(DIR, file), "utf8")
      .replaceAll("\r\n", "\n")
      .split(/^---$/m);
    const answer = body.trim().split("\n\n")[0];

    expect(answer.startsWith("#")).toBe(false);
    expect(answer.split(/\s+/).length).toBeLessThanOrEqual(100);
    expect(frontmatter.match(/pergunta:/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    // BR-LINK-009: publicações novas não contam cliques no SIL.
    expect(body).not.toMatch(/link curto|cliques (na|no) (aba|SIL)/i);
  });
});
