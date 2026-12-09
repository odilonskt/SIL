"use client";

import { useTranslations } from "next-intl";

/** Ids dos blocos da visão geral; `page.tsx` os aplica com `scroll-mt-16` para o link não parar atrás da barra. */
export const SECTION_IDS = {
  metrics: "secao-metricas",
  plan: "secao-plano",
  bots: "secao-bots",
  marketplaces: "secao-marketplaces",
  topProducts: "secao-top-produtos",
  automation: "secao-automacao",
} as const;

const LINKS = [
  { id: SECTION_IDS.metrics, label: "navMetrics" },
  { id: SECTION_IDS.plan, label: "navPlan" },
  { id: SECTION_IDS.bots, label: "navBots" },
  { id: SECTION_IDS.marketplaces, label: "navMarketplaces" },
  { id: SECTION_IDS.topProducts, label: "navTopProducts" },
  { id: SECTION_IDS.automation, label: "navAutomation" },
] as const;

/** Atalhos para cada bloco: fixa no topo ao rolar e, no celular, rola na horizontal sem estourar a tela. */
export function SectionNav() {
  const t = useTranslations("DashboardHome");
  return (
    <nav
      aria-label={t("navLabel")}
      className="sticky top-0 z-10 -mx-gutter mb-6 border-b border-border bg-background/95 px-gutter backdrop-blur supports-[backdrop-filter]:bg-background/80"
    >
      <ul className="flex gap-2 overflow-x-auto py-2">
        {LINKS.map(({ id, label }) => (
          <li key={id} className="shrink-0">
            <a
              href={`#${id}`}
              className="inline-flex min-h-9 items-center rounded-full border border-border px-4 text-sm font-medium text-muted-foreground transition-colors duration-150 ease-out hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:min-h-11"
            >
              {t(label)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
