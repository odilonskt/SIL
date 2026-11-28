"use client";

import { useCallback, useEffect, useState } from "react";

import { Check } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import type { BillingCycle, Plan } from "@/components/settings/types";
import { buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

// Decisão editorial (não é dado de vendas): no máximo um plano leva o selo "Recomendado".
export const RECOMMENDED_TIER = "PRO";

type FeatureKey =
  | "linksPerMonth"
  | "publicationsPerMonth"
  | "aiGenerationsPerMonth"
  | "api"
  | "teamMembers"
  | "automaticMode"
  | "marketplaces";

export type Cell =
  { kind: "bool"; value: boolean } | { kind: "limit"; value: number | null } | { kind: "text" };

/** Linha só existe se o backend expõe o campo em todos os planos; `null` num limite = ilimitado. */
export function buildRows(plans: Plan[]): { key: FeatureKey; cells: Cell[] }[] {
  const defs: { key: FeatureKey; read: (p: Plan) => Cell | undefined }[] = [
    { key: "linksPerMonth", read: (p) => ({ kind: "limit", value: p.maxAffiliateLinksPerMonth }) },
    {
      key: "publicationsPerMonth",
      read: (p) => ({ kind: "limit", value: p.maxPublicationsPerMonth }),
    },
    {
      key: "aiGenerationsPerMonth",
      read: (p) =>
        p.maxAiGenerationsPerMonth === undefined
          ? undefined
          : { kind: "limit", value: p.maxAiGenerationsPerMonth },
    },
    { key: "api", read: (p) => ({ kind: "bool", value: p.apiEnabled }) },
    { key: "teamMembers", read: (p) => ({ kind: "limit", value: p.maxTeamMembers }) },
    {
      key: "automaticMode",
      read: (p) =>
        p.automaticModeEnabled === undefined
          ? undefined
          : { kind: "bool", value: p.automaticModeEnabled },
    },
    { key: "marketplaces", read: () => ({ kind: "text" }) },
  ];
  return defs.flatMap(({ key, read }) => {
    const cells = plans.map(read);
    return cells.every((c): c is Cell => c !== undefined) ? [{ key, cells }] : [];
  });
}

/** FREE só tem ciclo mensal e aparece nos dois; os pagos filtram pelo ciclo escolhido. */
export function plansForCycle(plans: Plan[], cycle: BillingCycle): Plan[] {
  return plans
    .filter((p) => p.tier === "FREE" || p.billingCycle === cycle)
    .toSorted((a, b) => a.priceInCents - b.priceInCents);
}

/** Menor preço mensal pago; sem plano mensal pago devolve null (o chamador não mostra nada). */
export function lowestPaidMonthly(plans: Plan[]): Plan | null {
  return (
    plans
      .filter((p) => p.billingCycle === "MONTHLY" && p.priceInCents > 0)
      .toSorted((a, b) => a.priceInCents - b.priceInCents)[0] ?? null
  );
}

export function formatPlanPrice(locale: string, cents: number): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" }).format(cents / 100);
}

/**
 * % de economia do anual vs. 12x o mensal do mesmo tier, arredondado pra baixo.
 * Sem os dois ciclos pro tier (ou mensal grátis/zero), devolve null — quem chama não mostra nada.
 */
export function yearlySavingsPercent(plans: Plan[], tier: string): number | null {
  const monthly = plans.find((p) => p.tier === tier && p.billingCycle === "MONTHLY");
  const yearly = plans.find((p) => p.tier === tier && p.billingCycle === "YEARLY");
  if (!monthly || !yearly || monthly.priceInCents <= 0) return null;
  const monthlyAnnualized = monthly.priceInCents * 12;
  if (yearly.priceInCents >= monthlyAnnualized) return null;
  return Math.floor((1 - yearly.priceInCents / monthlyAnnualized) * 100);
}

export function PricingMatrix() {
  const t = useTranslations("Pricing");
  const nav = useTranslations("Nav");
  const locale = useLocale();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState(false);
  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await api.get<Plan[]>("/payments/plans");
      setPlans(res.data);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <LoadError message={t("loadError")} retryLabel={t("retry")} onRetry={() => void load()} />
    );
  }
  if (!plans) {
    return (
      <p role="status" className="text-center text-muted-foreground">
        {t.has("loading") ? t("loading") : "…"}
      </p>
    );
  }
  const visible = plansForCycle(plans, cycle);
  if (visible.length === 0) {
    return <p className="text-center text-muted-foreground">{t("empty")}</p>;
  }

  const number = new Intl.NumberFormat(locale);
  const tierName = (p: Plan) => (t.has(`tiers.${p.tier}`) ? t(`tiers.${p.tier}`) : p.name);
  const rows = buildRows(visible);

  const renderCell = (c: Cell) => {
    if (c.kind === "text") return t("marketplacesValue");
    if (c.kind === "bool") {
      return c.value ? (
        <span className="inline-flex items-center gap-1">
          <Check className="h-4 w-4" aria-hidden="true" />
          {t("included")}
        </span>
      ) : (
        <span className="text-muted-foreground line-through">{t("notIncluded")}</span>
      );
    }
    return c.value === null ? t("unlimited") : number.format(c.value);
  };

  return (
    <div className="space-y-8">
      <div role="group" aria-label={t("cycleLabel")} className="flex justify-center">
        <div className="inline-flex rounded-lg border border-border p-1">
          {(["MONTHLY", "YEARLY"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cycle === c}
              onClick={() => setCycle(c)}
              className={cn(
                "min-h-11 rounded-md px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                cycle === c
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t(c === "MONTHLY" ? "monthly" : "yearly")}
            </button>
          ))}
        </div>
      </div>

      <h2 className="sr-only">{t("caption")}</h2>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((p, i) => {
          const headingId = `plan-${p.id}`;
          const savings = p.billingCycle === "YEARLY" ? yearlySavingsPercent(plans, p.tier) : null;
          const recommended = p.tier === RECOMMENDED_TIER;
          return (
            <li key={p.id}>
              <article
                aria-labelledby={headingId}
                className={cn(
                  "flex h-full flex-col rounded-xl border bg-card p-6 transition-shadow duration-200 ease-out motion-safe:hover:shadow-md",
                  recommended ? "border-primary ring-1 ring-primary" : "border-border"
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 id={headingId} className="text-lg font-semibold">
                    {tierName(p)}
                  </h3>
                  {recommended && (
                    <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                      {t("recommended")}
                    </span>
                  )}
                </div>

                <p className="mt-4 text-3xl font-semibold tracking-tight">
                  {p.priceInCents === 0 ? (
                    t("free")
                  ) : (
                    <>
                      {formatPlanPrice(locale, p.priceInCents)}
                      <span className="ms-1 text-sm font-normal text-muted-foreground">
                        {p.billingCycle === "YEARLY" ? t("perYear") : t("perMonth")}
                      </span>
                    </>
                  )}
                </p>
                {savings !== null && (
                  <p className="mt-1 text-sm font-medium text-success">
                    {t("savings", { percent: savings })}
                  </p>
                )}

                <Link
                  href={p.tier === "FREE" ? "/register" : `/register?plan=${p.tier}`}
                  aria-describedby={headingId}
                  className={cn(
                    buttonVariants({ size: "lg", variant: recommended ? "default" : "outline" }),
                    "mt-6 w-full"
                  )}
                >
                  {p.tier === "FREE" ? nav("ctaPrimary") : t("ctaPaid")}
                </Link>

                <dl className="mt-6 space-y-3 border-t border-border pt-6 text-sm">
                  {rows.map((row) => (
                    <div key={row.key} className="flex items-start justify-between gap-4">
                      <dt className="text-muted-foreground">{t(row.key)}</dt>
                      <dd className="text-end font-medium">{renderCell(row.cells[i])}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            </li>
          );
        })}
      </ul>
      <p className="text-center text-sm text-muted-foreground">{t("currencyNote")}</p>
    </div>
  );
}
