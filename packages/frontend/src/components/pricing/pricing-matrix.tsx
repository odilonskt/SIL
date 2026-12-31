"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Check } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { PaymentTrust } from "@/components/settings/payment-trust";
import type { BillingCycle, Plan } from "@/components/settings/types";
import { buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { getPlans, trackFunnelStep } from "@/lib/api";
import { cn } from "@/lib/utils";

// Decisão editorial (não é dado de vendas): no máximo um plano leva o selo "Recomendado".
export const RECOMMENDED_TIER = "PRO";

type FeatureKey =
  | "linksPerMonth"
  | "publicationsPerMonth"
  | "aiGenerationsPerMonth"
  | "api"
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
      // sem automação não há publicação (BR-PUB-003): `null` ali não é "ilimitado".
      read: (p) =>
        p.automaticModeEnabled === false
          ? { kind: "bool", value: false }
          : { kind: "limit", value: p.maxPublicationsPerMonth },
    },
    {
      key: "aiGenerationsPerMonth",
      read: (p) =>
        p.maxAiGenerationsPerMonth === undefined
          ? undefined
          : { kind: "limit", value: p.maxAiGenerationsPerMonth },
    },
    { key: "api", read: (p) => ({ kind: "bool", value: p.apiEnabled }) },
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

/** Logado nunca volta ao cadastro: vai direto à assinatura. */
function planHref(tier: string, cycle: BillingCycle, isLoggedIn: boolean): string {
  const path = isLoggedIn ? "/settings/billing" : "/register";
  if (tier === "FREE") {
    return path;
  }
  return `${path}?plan=${tier}${cycle === "YEARLY" ? "&cycle=YEARLY" : ""}`;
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
  if (!monthly || !yearly || monthly.priceInCents <= 0) {
    return null;
  }
  const monthlyAnnualized = monthly.priceInCents * 12;
  if (yearly.priceInCents >= monthlyAnnualized) {
    return null;
  }
  return Math.floor((1 - yearly.priceInCents / monthlyAnnualized) * 100);
}

export function PricingMatrix() {
  const t = useTranslations("Pricing");
  const nav = useTranslations("Nav");
  const locale = useLocale();
  const { user } = useAuth();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState(false);
  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");
  const viewCounted = useRef(false);

  useEffect(() => {
    if (!viewCounted.current) {
      viewCounted.current = true;
      trackFunnelStep("pricing_view");
    }
  }, []);

  const load = useCallback(async () => {
    setError(false);
    try {
      setPlans(await getPlans());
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
        …
      </p>
    );
  }
  const visible = plansForCycle(plans, cycle);
  if (visible.length === 0) {
    return <p className="text-center text-muted-foreground">{t("empty")}</p>;
  }

  const number = new Intl.NumberFormat(locale);
  const tierName = (p: Plan) => (t.has(`tiers.${p.tier}`) ? t(`tiers.${p.tier}`) : p.name);

  const renderCell = (c: Cell): ReactNode => {
    if (c.kind === "text") {
      return <>{t("marketplacesValue")}</>;
    }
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
    return <>{c.value === null ? t("unlimited") : number.format(c.value)}</>;
  };

  return (
    <div>
      <div role="group" aria-label={t("cycleLabel")} className="mb-6 flex justify-center gap-2">
        {(["MONTHLY", "YEARLY"] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={cycle === c}
            onClick={() => setCycle(c)}
            className={buttonVariants({ variant: cycle === c ? "default" : "outline", size: "sm" })}
          >
            {t(c === "MONTHLY" ? "monthly" : "yearly")}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-start text-sm">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr>
              <th scope="col" className="p-3 text-start font-semibold">
                {t("feature")}
              </th>
              {visible.map((p) => (
                <th key={p.id} scope="col" className="p-3 text-start align-top font-semibold">
                  <span className="block">{tierName(p)}</span>
                  {p.tier === RECOMMENDED_TIER && (
                    <span className="mt-1 inline-block rounded-md border border-border px-2 py-0.5 text-xs">
                      {t("recommended")}
                    </span>
                  )}
                  <span className="mt-2 block text-lg">
                    {p.priceInCents === 0 ? (
                      t("free")
                    ) : (
                      <>
                        {formatPlanPrice(locale, p.priceInCents)}
                        <span className="text-sm font-normal text-muted-foreground">
                          {p.billingCycle === "YEARLY" ? t("perYear") : t("perMonth")}
                        </span>
                      </>
                    )}
                  </span>
                  {p.billingCycle === "YEARLY" &&
                    (() => {
                      const savings = yearlySavingsPercent(plans, p.tier);
                      return savings === null ? null : (
                        <span className="mt-1 block text-xs font-medium text-emerald-600">
                          {t("savings", { percent: savings })}
                        </span>
                      );
                    })()}
                  <Link
                    href={planHref(p.tier, p.billingCycle, !!user)}
                    className={cn(buttonVariants({ size: "sm" }), "mt-3")}
                    onClick={() => {
                      if (p.tier !== "FREE") {
                        trackFunnelStep("subscribe_click");
                      }
                    }}
                  >
                    {p.tier === "FREE" ? nav("ctaPrimary") : t("ctaPaid")}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {buildRows(visible).map((row) => (
              <tr key={row.key} className="border-t border-border">
                <th scope="row" className="p-3 text-start font-medium">
                  {t(row.key)}
                </th>
                {row.cells.map((c, i) => (
                  <td key={visible[i].id} className="p-3">
                    {renderCell(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">{t("currencyNote")}</p>
      <PaymentTrust plan className="mt-2 text-center" />
    </div>
  );
}
