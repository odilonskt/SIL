import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const appDir = __dirname;
const srcDir = path.join(appDir, "..");

const loadingFiles = readdirSync(appDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join(appDir, entry.name, "loading.tsx"))
  .filter((file) => {
    try {
      readFileSync(file);
      return true;
    } catch {
      return false;
    }
  });

const boundaryFiles = [
  path.join(appDir, "error.tsx"),
  path.join(appDir, "global-error.tsx"),
  path.join(appDir, "not-found.tsx"),
  path.join(srcDir, "components", "layout", "boundary-screen.tsx"),
  path.join(srcDir, "components", "layout", "loading-skeleton.tsx"),
  ...loadingFiles,
];

describe("route boundaries (source scan)", () => {
  it("loading.tsx existe só em dashboard, products, affiliate-links, automations e reports", () => {
    const names = loadingFiles.map((file) => path.basename(path.dirname(file))).sort();
    expect(names).toEqual(["affiliate-links", "automations", "dashboard", "products", "reports"]);
  });

  it("sem cor literal nem lado físico (usa tokens e classes lógicas)", () => {
    const forbidden = /bg-(gray|red|white|black)|text-(gray|red)|#[0-9a-f]{3,6}\b|\b(ml|mr|pl|pr|left|right)-/i;
    for (const file of boundaryFiles) {
      const code = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");
      expect({ file: path.basename(file), match: forbidden.exec(code)?.[0] }).toEqual({
        file: path.basename(file),
        match: undefined,
      });
    }
  });

  it("global-error não injeta script inline (CSP)", () => {
    const code = readFileSync(path.join(appDir, "global-error.tsx"), "utf8");
    expect(code).not.toMatch(/dangerouslySetInnerHTML|<script/);
  });

  it("not-found e error nunca leem error.message/stack/digest para a tela", () => {
    for (const file of ["error.tsx", "global-error.tsx"]) {
      const code = readFileSync(path.join(appDir, file), "utf8");
      expect(code).not.toMatch(/error\.(message|stack|digest)/);
    }
  });
});
