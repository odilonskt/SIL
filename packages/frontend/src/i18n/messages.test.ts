import { readdirSync, readFileSync } from "fs";
import { join } from "path";

type Messages = { Nav: Record<string, string> } & Record<string, unknown>;

const dir = join(__dirname, "..", "..", "messages");

function keyPaths(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([k, v]) => keyPaths(v, prefix ? `${prefix}.${k}` : k));
}

const load = (file: string): Messages =>
  JSON.parse(readFileSync(join(dir, file), "utf-8")) as Messages;
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .toSorted((a, b) => a.localeCompare(b));
// Escopo Nav: es, zh, ja, ko e ar já divergem de pt.json fora do Nav (79 chaves da Landing).
// shortcut: ampliar para o arquivo inteiro quando essa divergência for resolvida.
const navKeys = (file: string): string[] =>
  keyPaths(load(file).Nav).toSorted((a, b) => a.localeCompare(b));
const ptKeys = navKeys("pt.json");

describe("messages/*.json", () => {
  it("cobre os 7 idiomas", () => {
    expect(files).toEqual([
      "ar.json",
      "en.json",
      "es.json",
      "ja.json",
      "ko.json",
      "pt.json",
      "zh.json",
    ]);
  });

  it.each(files)("%s tem exatamente as mesmas chaves de Nav que pt.json", (file) => {
    expect(navKeys(file)).toEqual(ptKeys);
  });

  it.each(files)("%s tem Nav.skipToContent e Nav.menu não vazios", (file) => {
    const { Nav } = load(file);
    expect(Nav.skipToContent).toEqual(expect.any(String));
    expect(Nav.menu).toEqual(expect.any(String));
    expect(Nav.skipToContent.length).toBeGreaterThan(0);
    expect(Nav.menu.length).toBeGreaterThan(0);
  });

  // Namespaces novos já nascem com paridade total (Nav ainda é o escopo dos antigos).
  describe.each(["Coupons", "Referrals"])("namespace %s", (ns) => {
    const keys = (file: string) =>
      keyPaths(load(file)[ns]).toSorted((a, b) => a.localeCompare(b));

    it.each(files)("%s tem as mesmas chaves de pt.json, todas preenchidas", (file) => {
      expect(keys(file)).toEqual(keys("pt.json"));
      expect(keys("pt.json").length).toBeGreaterThan(0);
      const flat = JSON.stringify(load(file)[ns]);
      expect(flat).not.toContain('""');
    });
  });
});
