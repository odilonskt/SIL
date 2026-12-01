"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import type { ZapiLimits } from "./zapi-types";

const pad = (hour: number) => `${String(hour).padStart(2, "0")}h`;

/** Proteção do número (GET /zapi/limits): regras fixas do servidor, em linguagem simples. Reduzem o risco; não garantem. */
export function ZapiLimitsCard({ limits }: Readonly<{ limits: ZapiLimits }>) {
  const t = useTranslations("Zapi.protection");
  const { quietHours, warmup } = limits;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm text-muted-foreground">
        <p>{t("intro")}</p>
        <ul className="list-disc space-y-1 ps-5">
          <li>{t("daily", { count: limits.dailyLimitByPlan })}</li>
          <li>{t("hourly", { count: limits.hourlyLimitPerChannel })}</li>
          <li>{t("gap", { seconds: limits.minGapSeconds, jitter: limits.gapJitterSeconds })}</li>
          <li>{t("quiet", { start: pad(quietHours.startHour), end: pad(quietHours.endHour) })}</li>
          <li>{t("warmup", { count: warmup.dailyLimit, days: warmup.days })}</li>
          {limits.contentRules && (
            <li>
              {t("content", {
                hours: limits.contentRules.duplicateWindowHours,
                groups: limits.contentRules.spreadMaxGroups,
                minutes: limits.contentRules.spreadWindowMinutes,
              })}
            </li>
          )}
        </ul>
      </CardContent>
    </Card>
  );
}
