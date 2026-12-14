"use client";

import { useTranslations } from "next-intl";

import type { AnalyticsDays } from "@/lib/api";

const OPTIONS: readonly (AnalyticsDays | undefined)[] = [undefined, 7, 30, 90];

/** Valor de `?days=`: só 7, 30 ou 90 valem; qualquer outra coisa volta a "Tudo" (sem filtro). */
export function parseDays(raw: string | null): AnalyticsDays | undefined {
  const n = Number(raw);
  return n === 7 || n === 30 || n === 90 ? n : undefined;
}

interface PeriodFilterProps {
  readonly value: AnalyticsDays | undefined;
  readonly onChange: (next: AnalyticsDays | undefined) => void;
}

/** Controle segmentado Tudo / 7 / 30 / 90 dias; o filtro é aplicado pelo backend (`days`). */
export function PeriodFilter({ value, onChange }: PeriodFilterProps) {
  const t = useTranslations("DashboardHome");
  return (
    <div
      role="group"
      aria-label={t("periodLabel")}
      className="inline-flex w-full rounded-lg border border-border bg-muted p-1 sm:w-auto"
    >
      {OPTIONS.map((option) => {
        const active = option === value;
        return (
          <button
            key={option ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`min-h-9 flex-1 rounded-md px-3 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:min-h-11 sm:flex-none ${
              active
                ? "bg-background text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option ? t("periodDays", { days: option }) : t("periodAll")}
          </button>
        );
      })}
    </div>
  );
}
