"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

import { Check, Minus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { PaymentTrust } from "@/components/settings/payment-trust";
import type { BillingCycle, Plan } from "@/components/settings/types";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { getPlans, trackFunnelStep } from "@/lib/api";
import { cn } from "@/lib/utils";

type FeatureKey =
  | "linksPerMonth"
  | "publicationsPerMonth"
  | "aiGenerationsPerMonth"
  | "api"
  | "automaticMode"
  | "readyBots"
  | "groupMonitor";

export type Cell = { kind: "bool"; value: boolean } | { kind: "limit"; value: number | null };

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
    // As duas linhas só existem onde algum plano comparado inclui o recurso.
    {
      key: "readyBots",
      read: (p) => {
        if (!plans.some((other) => other.maxActiveBots)) {
          return undefined;
        }
        return p.maxActiveBots
          ? { kind: "limit", value: p.maxActiveBots }
          : { kind: "bool", value: false };
      },
    },
    {
      key: "groupMonitor",
      read: (p) =>
        plans.some((other) => other.maxMonitors)
          ? { kind: "bool", value: !!p.maxMonitors }
          : undefined,
    },
    { key: "api", read: (p) => ({ kind: "bool", value: p.apiEnabled }) },
    {
      key: "automaticMode",
      read: (p) =>
        p.automaticModeEnabled === undefined
          ? undefined
          : { kind: "bool", value: p.automaticModeEnabled },
    },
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

/** A luz do card segue o ponteiro (utilitário `spotlight`). */
function followPointer(e: PointerEvent<HTMLDivElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - box.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - box.top}px`);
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
  const rows = buildRows(visible);
  const bestSavings = Math.max(0, ...plans.map((p) => p.yearlySavingsPercent ?? 0));
  const groups = [
    { key: "byFeatures", items: visible.filter((p) => !p.activeGroups) },
    { key: "byGroups", items: visible.filter((p) => !!p.activeGroups) },
  ].filter((g) => g.items.length > 0);
  const cycleName = (c: BillingCycle) => {
    if (c === "MONTHLY") {
      return t("monthly");
    }
    return bestSavings > 0 ? t("yearlyWithSavings", { percent: bestSavings }) : t("yearly");
  };

  const renderPlan = (p: Plan) => {
    const column = visible.indexOf(p);
    return (
      <li key={p.id}>
        <Card
          className={cn(
            "flex h-full flex-col gap-4 p-5 shadow-card sm:p-6",
            p.recommended ? "border-beam border-primary" : "spotlight"
          )}
          onPointerMove={p.recommended ? undefined : followPointer}
        >
          <div>
            <h3 className="text-xl font-semibold">{t("planName", { name: tierName(p) })}</h3>
            {!!p.activeGroups && (
              <p className="text-sm text-muted-foreground">
                {t("activeGroups", { count: p.activeGroups })}
              </p>
            )}
          </div>
          {p.recommended && <Badge className="self-start">{t("recommended")}</Badge>}
          <div>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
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
            {!!p.yearlySavingsPercent && (
              <p className="mt-1 text-sm font-medium text-success">
                {t("savings", { percent: p.yearlySavingsPercent })}
              </p>
            )}
          </div>
          <ul className="flex-1 space-y-2 text-sm">
            {rows.map((row) => {
              const cell = row.cells[column];
              const included = cell.kind === "limit" || cell.value;
              let text = t(row.key);
              if (cell.kind === "limit") {
                text += `: ${cell.value === null ? t("unlimited") : number.format(cell.value)}`;
              }
              return (
                <li
                  key={row.key}
                  className={cn("flex items-start gap-2", !included && "text-muted-foreground")}
                >
                  {included ? (
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <Minus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    <span className="sr-only">{included ? t("included") : t("notIncluded")}: </span>
                    {text}
                  </span>
                </li>
              );
            })}
          </ul>
          <Link
            href={planHref(p.tier, p.billingCycle, !!user)}
            className={cn(
              buttonVariants({ variant: p.recommended ? "default" : "outline" }),
              "min-h-11 w-full",
              p.recommended && "button-shine"
            )}
            onClick={() => {
              if (p.tier !== "FREE") {
                trackFunnelStep("subscribe_click");
              }
            }}
          >
            {p.tier === "FREE" ? nav("ctaPrimary") : t("choose", { name: tierName(p) })}
          </Link>
        </Card>
      </li>
    );
  };

  return (
    <div className="space-y-8">
      <div
        role="group"
        aria-label={t("cycleLabel")}
        className="mx-auto flex w-fit flex-wrap justify-center gap-1 rounded-lg border border-border bg-muted p-1"
      >
        {(["MONTHLY", "YEARLY"] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={cycle === c}
            onClick={() => setCycle(c)}
            className={cn(
              "min-h-11 rounded-md px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:transition-none",
              cycle === c ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
            )}
          >
            {cycleName(c)}
          </button>
        ))}
      </div>

      {groups.map(({ key, items }) => (
        <section key={key} aria-labelledby={`plans-${key}`} className="space-y-4">
          <h2 id={`plans-${key}`} className="text-sm font-semibold text-muted-foreground">
            {t(key)}
          </h2>
          <ul className="stagger-in grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
            {items.map(renderPlan)}
          </ul>
        </section>
      ))}

      <div className="space-y-2 text-center text-sm text-muted-foreground">
        <p>{t("marketplacesNote")}</p>
        <p>{t("currencyNote")}</p>
        <PaymentTrust plan />
      </div>
    </div>
  );
}
