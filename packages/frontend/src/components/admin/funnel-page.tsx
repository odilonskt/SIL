"use client";

import { useCallback, useEffect, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { MonitoringSkeleton } from "@/components/skeletons/page-skeletons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { getSalesFunnel, type SalesFunnel } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

const STAGES = ["pricingViews", "subscribeClicks", "checkoutsCreated", "paid"] as const;
const OUTCOMES = ["pending", "failed", "expired"] as const;

export function FunnelPage() {
  const t = useTranslations("AdminFunnel");
  const locale = useLocale();
  const [data, setData] = useState<SalesFunnel | null>(null);
  const [error, setError] = useState("");
  const loadError = t("loadError");

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await getSalesFunnel());
    } catch (err) {
      setError(getApiErrorMessage(err, loadError));
    }
  }, [loadError]);

  useEffect(() => {
    void load();
  }, [load]);

  const number = new Intl.NumberFormat(locale);
  const max = data ? Math.max(1, ...STAGES.map((stage) => data[stage])) : 1;

  let body = <MonitoringSkeleton />;
  if (error) {
    body = <LoadError message={error} retryLabel={t("retry")} onRetry={() => void load()} />;
  } else if (data && STAGES.every((stage) => data[stage] === 0)) {
    body = <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  } else if (data) {
    body = (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{t("stagesTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {STAGES.map((stage) => (
                <li key={stage} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>{t(stage)}</span>
                    <span className="font-semibold tabular-nums">{number.format(data[stage])}</span>
                  </div>
                  {/* Barra decorativa: o número ao lado já é o dado. */}
                  <div aria-hidden="true" className="h-3 rounded-e-sm bg-muted">
                    <div
                      className="h-full rounded-e-sm bg-primary"
                      style={{ width: `${(data[stage] / max) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted-foreground">{t("hitsNote")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{t("outcomesTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-3">
              {OUTCOMES.map((outcome) => (
                <div key={outcome}>
                  <dt className="text-sm text-muted-foreground">{t(outcome)}</dt>
                  <dd className="text-3xl font-semibold tabular-nums">
                    {number.format(data[outcome])}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-muted-foreground">{t("refundedNote")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      {body}
    </div>
  );
}
