/**
 * Guarda de minimalismo (change redesign-site-shadcn-style): varre o código da Landing, da visão
 * geral do dashboard e do shell. Os tetos vêm do spec `site-minimalist-design`; mudar só aqui.
 * A change redesign-neon-premium-ui liberou gradiente, sombra, blur, escala e magicui no herói (destaque
 * neon); hex, cor com número, peso pesado e os tetos de seção continuam proibidos.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MAX_LANDING_SECTIONS = 7;
const MAX_LANDING_MAGICUI_MODULES = 4;
const MAX_OVERVIEW_MAGICUI_MODULES = 1;
const MAX_LANDING_TEXT_SIZES = 6;

const SRC = path.resolve(__dirname, "..");
const read = (rel: string) =>
  readFileSync(path.join(SRC, rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
// Sem as importações: nomes de arquivo como "back-to-top-button" casariam com `to-`.
const body = (rel: string) => read(rel).replace(/^import[\s\S]*?from\s+"[^"]+";?$/gm, "");

const isSource = (f: string) => f.endsWith(".tsx") && !f.includes(".test.");
// Pasta ausente (ex.: components/referrals fora deste commit) não varre nada.
const dir = (rel: string) =>
  (existsSync(path.join(SRC, rel)) ? readdirSync(path.join(SRC, rel)) : [])
    .filter(isSource)
    .map((f) => `${rel}/${f}`);

// Seções desmontadas da página; os arquivos e as chaves de texto saem na #130.
// integration-flow-diagram não é da Landing (usado por affiliate-links-list).
const NOT_ON_LANDING = [
  "benefits-section",
  "getting-started-section",
  "stats-section",
  "testimonials-section",
  "integration-flow-diagram",
];
const landingFiles = [
  "app/page.tsx",
  ...dir("components/home").filter((f) => !NOT_ON_LANDING.some((n) => f.includes(n))),
];

const overviewFiles = [
  "app/dashboard/page.tsx",
  "components/dashboard/real-time-stats.tsx",
  "components/dashboard/marketplace-breakdown.tsx",
  "components/dashboard/top-products.tsx",
  "components/dashboard/plan-card.tsx",
  "components/dashboard/bots-card.tsx",
  "components/dashboard/account-numbers.tsx",
  "components/dashboard/block-error.tsx",
  "components/dashboard/campaigns-overview.tsx",
  "components/dashboard/channels-card.tsx",
  "components/dashboard/clicks-week.tsx",
  "components/dashboard/clicks-chart.tsx",
  "components/profile/activity-feed.tsx",
];
const shellFiles = [
  "components/layout/dashboard-shell.tsx",
  "components/layout/app-sidebar.tsx",
  "components/layout/journey-nav.tsx",
  "components/layout/section-sidebar.tsx",
];
// Cupons e indicação: dashboard/admin, sem estilo fora das regras do mínimo.
const couponFiles = [
  ...dir("components/coupons"),
  ...dir("components/referrals"),
  "components/ui/copy-button.tsx",
  "components/ui/live-region.tsx",
];
const scanned = [...landingFiles, ...overviewFiles, ...shellFiles, ...couponFiles];

const FORBIDDEN: Record<string, RegExp> = {
  "cor com número": /\b(?:bg|text|border|ring|fill|stroke)-[a-z]+-\d{2,3}\b/,
  hex: /#[0-9a-fA-F]{3,8}\b/,
  "valor arbitrário": /text-\[|py-\[|px-\[/,
  "peso pesado": /font-(bold|extrabold|black)/,
};

describe("minimalismo: Landing, visão geral e shell", () => {
  const page = read("app/page.tsx");

  it("Landing tem no máximo 7 seções e não monta Stats nem Testimonials", () => {
    expect(page.match(/<\w+Section\s*\/>/g)?.length ?? 0).toBeLessThanOrEqual(MAX_LANDING_SECTIONS);
    expect(page).not.toContain("<StatsSection");
    expect(page).not.toContain("<TestimonialsSection");
  });

  it("limita os módulos de magicui", () => {
    const modules = (files: string[]) =>
      new Set(files.flatMap((f) => read(f).match(/@\/components\/magicui\/[\w-]+/g) ?? []));
    expect(modules(landingFiles).size).toBeLessThanOrEqual(MAX_LANDING_MAGICUI_MODULES);
    expect(modules([...overviewFiles, ...shellFiles]).size).toBeLessThanOrEqual(
      MAX_OVERVIEW_MAGICUI_MODULES
    );
  });

  it.each(Object.entries(FORBIDDEN))("sem %s", (_name, re) => {
    const hits = scanned.filter((f) => re.test(body(f)));
    expect(hits).toEqual([]);
  });

  it("sem borda entre seções (border-t/b em <section)", () => {
    const hits = landingFiles.filter((f) =>
      /<section[^>]*className="[^"]*\bborder-[tb]\b/.test(read(f))
    );
    expect(hits).toEqual([]);
  });

  it("no máximo 6 tamanhos text-* distintos na Landing", () => {
    const sizes = new Set(
      landingFiles.flatMap((f) => read(f).match(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/g) ?? [])
    );
    expect(sizes.size).toBeLessThanOrEqual(MAX_LANDING_TEXT_SIZES);
  });

  it("visão geral não monta o que D8 removeu", () => {
    const overview = read("app/dashboard/page.tsx");
    for (const name of [
      "MarketplaceCarousel",
      "AutomationPipelineDiagram",
      "StatsCards",
      "FeedbackChart",
      "BlurFade",
    ]) {
      expect(overview).not.toContain(name);
    }
    expect(existsSync(path.join(SRC, "app/dashboard/page.tsx"))).toBe(true);
  });
});
