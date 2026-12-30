import fs from "node:fs";
import path from "node:path";

const dir = path.join(__dirname, "../../messages");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
const load = (f: string): Record<string, unknown> =>
  JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Record<string, unknown>;

function flat(o: unknown, prefix = ""): [string, string][] {
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, String(v)]]
  );
}
// Nomes das variáveis, inclusive a de um plural ICU ({n, plural, ...}); as formas internas não contam.
const vars = (s: string) =>
  [...s.matchAll(/\{(\w+)[,}]/g)]
    .map((m) => m[1])
    .sort((a, b) => a.localeCompare(b))
    .join(",");

describe.each(["Coupons", "Referrals"])("interpolações do namespace %s", (ns) => {
  const pt = flat(load("pt.json")[ns]);
  it.each(files)("%s usa as mesmas variáveis {x} de pt.json", (file) => {
    const other = Object.fromEntries(flat(load(file)[ns]));
    for (const [key, value] of pt) {
      expect([key, vars(other[key] ?? "")]).toEqual([key, vars(value)]);
    }
  });
});
