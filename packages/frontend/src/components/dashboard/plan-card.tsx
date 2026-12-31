"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { formatPlanPrice, lowestPaidMonthly } from "@/components/pricing/pricing-matrix";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getPlans } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { billingPath, isExpiringSoon } from "@/lib/plan-tier";
import { readSubscription } from "@/lib/shared-reads";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";
import { useLoad } from "./use-load";

/**
 * Plano de /payments/me e, sem plano, o menor mensal pago de /payments/plans; nenhum valor é digitado aqui.
 * Assinatura e checkout ficam em /settings/billing; a lista de planos, em /precos.
 */
export function PlanCard() {
  const t = useTranslations("DashboardHome");
  const locale = useLocale();
  const { state: subState, retry } = useLoad(readSubscription);
  const { state: plansState } = useLoad(getPlans);

  let body;
  if (subState.status === "error") {
    body = (
      <LoadError
        message={getApiErrorMessage(subState.error, t("planError"))}
        onRetry={retry}
        retryLabel={t("retry")}
      />
    );
  } else if (subState.status === "loading" || plansState.status === "loading") {
    body = (
      <>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-40 pointer-coarse:h-11" />
      </>
    );
  } else {
    const { subscription } = subState.data;
    const plan = subscription && subscription.plan.tier !== "FREE" ? subscription.plan : null;
    // Sem plano e sem preço (falha em /payments/plans ou nenhum plano pago): só o botão, sem valor.
    const lowest = plansState.status === "ready" ? lowestPaidMonthly(plansState.data) : null;
    // O contrato de Plan diz number, mas um plano sob consulta pode vir sem preço.
    const cents: number | null = plan?.priceInCents ?? null;
    const renew =
      !!plan && !subscription?.cancelAtPeriodEnd && isExpiringSoon(subscription?.expiresAt);
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" aria-hidden="true" />
          <span className="font-medium">{subscription?.plan.name ?? t("planNone")}</span>
          {subscription && (
            <Badge dot variant={subscription.status === "ACTIVE" ? "success" : "outline"}>
              {t(`planStatus.${subscription.status}`)}
            </Badge>
          )}
        </div>
        {plan && subscription?.trial && subscription.expiresAt && (
          <p className="text-sm text-muted-foreground">
            {t("planTrial", {
              date: new Date(subscription.expiresAt).toLocaleDateString(locale),
            })}
          </p>
        )}
        {plan && !subscription?.trial && (
          <p className="text-sm text-muted-foreground">
            {cents === null
              ? t("planOnRequest")
              : t("planPrice", {
                  price: formatPlanPrice(locale, cents),
                  cycle: plan.billingCycle,
                })}
            {subscription?.expiresAt &&
              ` · ${t("planExpires", {
                date: new Date(subscription.expiresAt).toLocaleDateString(locale),
              })}`}
          </p>
        )}
        {!plan && lowest && (
          <p className="text-sm text-muted-foreground">
            {t("planStartingAt", { price: formatPlanPrice(locale, lowest.priceInCents) })}
          </p>
        )}
        {renew ? (
          <Link
            href={billingPath(plan.tier, plan.billingCycle)}
            className={`${buttonVariants()} w-full sm:w-auto`}
          >
            {t(subscription?.trial ? "planSubscribe" : "planRenew")}
          </Link>
        ) : (
          <Link
            href={plan ? "/settings/billing" : "/precos"}
            className={`${buttonVariants({ variant: "outline" })} w-full sm:w-auto`}
          >
            {plan ? t("planManage") : t("planSeePlans")}
          </Link>
        )}
      </>
    );
  }

  return (
    <Card className={CARD} aria-busy={subState.status === "loading"}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle className="text-base">{t("planTitle")}</CardTitle>
      </CardHeader>
      <CardContent className={`${CARD_CONTENT} flex flex-col items-start gap-4`}>
        {body}
      </CardContent>
    </Card>
  );
}
