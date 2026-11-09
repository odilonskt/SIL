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
const navKeys = (file: string): string[] =>
  keyPaths(load(file).Nav).toSorted((a, b) => a.localeCompare(b));
const ptKeys = navKeys("pt.json");
const allKeys = (file: string): string[] =>
  keyPaths(load(file)).toSorted((a, b) => a.localeCompare(b));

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

  it.each(files)("%s tem exatamente as mesmas chaves de pt.json (arquivo inteiro)", (file) => {
    expect(allKeys(file)).toEqual(allKeys("pt.json"));
  });

  it.each(files)("%s tem exatamente as mesmas chaves de Nav que pt.json", (file) => {
    expect(navKeys(file)).toEqual(ptKeys);
  });

  describe.each(["Forms", "Live", "Hero", "Features", "Footer", "Showcase", "Composer"])(
    "namespace %s",
    (ns) => {
      const keys = (file: string): string[] =>
        keyPaths((load(file) as Record<string, unknown>)[ns]).toSorted((a, b) =>
          a.localeCompare(b)
        );

      it("existe em pt.json com chaves", () => {
        expect(keys("pt.json").length).toBeGreaterThan(1);
      });

      it.each(files)("%s tem as mesmas chaves de pt.json", (file) => {
        expect(keys(file)).toEqual(keys("pt.json"));
      });
    }
  );

  it.each(files)("%s tem Nav.skipToContent e Nav.menu não vazios", (file) => {
    const { Nav } = load(file);
    expect(Nav.skipToContent).toEqual(expect.any(String));
    expect(Nav.menu).toEqual(expect.any(String));
    expect(Nav.skipToContent.length).toBeGreaterThan(0);
    expect(Nav.menu.length).toBeGreaterThan(0);
  });

  // Namespaces novos já nascem com paridade total (Nav ainda é o escopo dos antigos).
  describe.each(["Coupons", "Referrals"])("namespace %s", (ns) => {
    const keys = (file: string) => keyPaths(load(file)[ns]).toSorted((a, b) => a.localeCompare(b));

    it.each(files)("%s tem as mesmas chaves de pt.json, todas preenchidas", (file) => {
      expect(keys(file)).toEqual(keys("pt.json"));
      expect(keys("pt.json").length).toBeGreaterThan(0);
      const flat = JSON.stringify(load(file)[ns]);
      expect(flat).not.toContain('""');
    });
  });
});

// Varredura final da Landing (spec landing-conversion): alegações, "em massa" e preço literal.
const LANDING_NS = [
  "Nav",
  "Hero",
  "Features",
  "Integrations",
  "Plans",
  "FAQ",
  "CTA",
  "Footer",
  "Showcase",
];
const ORPHANS = ["integration-flow"];
const homeDir = join(__dirname, "..", "components", "home");
const homeSources = readdirSync(homeDir)
  .filter((f) => f.endsWith(".tsx") && !f.includes(".test.") && !ORPHANS.some((o) => f.includes(o)))
  .map((f) => readFileSync(join(homeDir, f), "utf-8"));
const FORBIDDEN_CLAIMS =
  /avalia|rese[ñn]a|\breviews?\b|#\s?1(?!\d)|aggregateRating|"@type":\s*"Review"|R\$\s*\d|US\$\s*\d/i;
// Negação ("Não fazemos envio em massa") é permitida; promessa não.
const BULK = /em massa|env[ií]os? masivos?|bulk|mass(?:ive)? (?:send|messag)/i;
const withoutNegation = (s: string): string =>
  s.replace(
    /(?:Não fazemos envio em massa|No hacemos envíos masivos|We do not do bulk sending).?/g,
    ""
  );

describe("varredura final da Landing", () => {
  it.each(files)("%s: namespaces da Landing sem alegação nem preço", (file) => {
    const m = load(file) as Record<string, unknown>;
    const text = JSON.stringify(LANDING_NS.map((ns) => m[ns]));
    expect(text).not.toMatch(FORBIDDEN_CLAIMS);
    expect(withoutNegation(text)).not.toMatch(BULK);
  });

  it("components/home/*.tsx sem alegação, preço nem 'em massa'", () => {
    for (const src of homeSources) {
      expect(src).not.toMatch(FORBIDDEN_CLAIMS);
      expect(src).not.toMatch(BULK);
    }
  });
});
