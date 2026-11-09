import { readFileSync } from "fs";
import { join } from "path";

const css = readFileSync(join(__dirname, "globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  const vars: Record<string, string> = {};
  for (const line of body.split("\n").map((l) => l.trim())) {
    const i = line.indexOf(":");
    if (line.startsWith("--") && line.endsWith(";")) {
      vars[line.slice(2, i)] = line.slice(i + 1, -1).trim();
    }
  }
  return vars;
}

function parseOklch(oklch: string): number[] {
  const nums = oklch
    .slice(oklch.indexOf("(") + 1, oklch.indexOf(")"))
    .trim()
    .split(" ")
    .map(Number);
  if (nums.length < 3 || nums.some(Number.isNaN)) {
    throw new Error(`oklch inválido: ${oklch}`);
  }
  return nums;
}

// OKLCH -> sRGB linear (clamped ao gamut) -> luminância relativa WCAG.
function luminance(oklch: string): number {
  const [L, C, deg] = parseOklch(oklch);
  const h = (deg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ].map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe.each([":root", ".dark"])("contraste em %s", (selector) => {
  const t = { ...block(":root"), ...block(selector) };

  it("--primary vs --primary-foreground >= 4,5:1", () => {
    expect(ratio(t["primary"], t["primary-foreground"])).toBeGreaterThanOrEqual(4.5);
  });

  it("--accent vs --accent-foreground >= 4,5:1", () => {
    expect(ratio(t["accent"], t["accent-foreground"])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["background", "card", "muted"])("--ring vs --%s >= 3:1", (bg) => {
    expect(ratio(t["ring"], t[bg])).toBeGreaterThanOrEqual(3);
  });

  it.each(["background", "card", "muted"])("--success como texto vs --%s >= 4,5:1", (bg) => {
    expect(ratio(t["success"], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["success", "warning"])("--%s-foreground vs --%s >= 4,5:1", (name) => {
    expect(ratio(t[`${name}-foreground`], t[name])).toBeGreaterThanOrEqual(4.5);
  });

  // Mapeamento --color-fd-primary(-foreground) do fumadocs: link/item ativo (texto) e preenchimento.
  it("--ring vs --background >= 4,5:1 (fumadocs: texto e preenchimento do primário)", () => {
    expect(ratio(t["ring"], t["background"])).toBeGreaterThanOrEqual(4.5);
  });

  it("--primary tem matiz verde (120-170)", () => {
    const hue = parseOklch(t["primary"])[2];
    expect(hue).toBeGreaterThanOrEqual(120);
    expect(hue).toBeLessThanOrEqual(170);
  });
});
