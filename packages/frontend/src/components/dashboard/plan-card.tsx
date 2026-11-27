"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getMySubscription } from "@/lib/api";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";
import { useLoad } from "./use-load";

/** Plano e situação vindos de /payments/me; a assinatura e o checkout ficam em /settings/billing. */
export function PlanCard() {
  const t = useTranslations("DashboardHome");
  const { state, retry } = useLoad(getMySubscription);

  let body;
  if (state.status === "loading") {
    body = (
      <>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-10 w-40 pointer-coarse:h-11" />
      </>
    );
  } else if (state.status === "error") {
    body = <LoadError message={t("planError")} onRetry={retry} retryLabel={t("retry")} />;
  } else {
    const subscription = state.data.subscription;
    const isPaid = subscription !== null && subscription.plan.tier !== "FREE";
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{subscription?.plan.name ?? t("planNone")}</span>
          {subscription && (
            <Badge variant={subscription.status === "ACTIVE" ? "default" : "outline"}>
              {t(`planStatus.${subscription.status}`)}
            </Badge>
          )}
        </div>
        <Link
          href="/settings/billing"
          className={buttonVariants({ variant: isPaid ? "outline" : "default" })}
        >
          {isPaid ? t("planManage") : t("planSubscribe")}
        </Link>
      </>
    );
  }

  return (
    <Card className={CARD} aria-busy={state.status === "loading"}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle className="text-base">{t("planTitle")}</CardTitle>
      </CardHeader>
      <CardContent className={`${CARD_CONTENT} flex flex-col items-start gap-4`}>
        {body}
      </CardContent>
    </Card>
  );
}
