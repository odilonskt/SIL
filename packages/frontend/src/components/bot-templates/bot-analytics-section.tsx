"use client";

import { useCallback, useEffect, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { botAnalyticsApi, type BotAnalytics, type BotAnalyticsPeriod } from "./bot-templates-api";

const PERIODS: BotAnalyticsPeriod[] = ["weekly", "monthly"];

const formatRatio = (value: number | null, locale: string): string =>
  value === null ? "—" : value.toLocaleString(locale, { maximumFractionDigits: 1 });

/** Envios e cliques de cada bot pronto que o usuário ativou, no período escolhido. */
export function BotAnalyticsSection(): React.JSX.Element {
  const t = useTranslations("BotTemplates.analytics");
  const tState = useTranslations("ScreenStates");
  const locale = useLocale();
  const [period, setPeriod] = useState<BotAnalyticsPeriod>("weekly");
  const [bots, setBots] = useState<BotAnalytics[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    async (selected: BotAnalyticsPeriod) => {
      setBots(null);
      setError("");
      try {
        setBots(await botAnalyticsApi.list(selected));
      } catch (err) {
        setError(getApiErrorMessage(err, t("loadError")));
      }
    },
    [t]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- recarrega do backend a cada período
    void load(period);
  }, [load, period]);

  return (
    <section className="space-y-3" aria-labelledby="bot-analytics-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="bot-analytics-title" className="text-lg font-semibold">
          {t("title")}
        </h2>
        <div className="flex gap-2">
          {PERIODS.map((p) => (
            <Button
              key={p}
              type="button"
              size="sm"
              variant={period === p ? "default" : "outline"}
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
            >
              {t(p)}
            </Button>
          ))}
        </div>
      </div>

      {error && (
        <LoadError message={error} onRetry={() => void load(period)} retryLabel={tState("retry")} />
      )}

      {!bots && !error && <Skeleton className="h-32 rounded-lg" aria-label={t("loading")} />}

      {bots?.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}

      <ul className="space-y-3">
        {bots?.map((bot) => (
          <li key={bot.botTemplateId}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{bot.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <dl className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">{t("sent")}</dt>
                    <dd className="text-lg font-semibold">{bot.sent}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("clicks")}</dt>
                    <dd className="text-lg font-semibold">{bot.clicks}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("perSent")}</dt>
                    <dd className="text-lg font-semibold">
                      {formatRatio(bot.clicksPerSent, locale)}
                    </dd>
                  </div>
                </dl>
                {bot.topProducts.length > 0 && (
                  <div>
                    <p className="text-muted-foreground">{t("topProducts")}</p>
                    <ol className="list-decimal pl-5">
                      {bot.topProducts.map((p) => (
                        <li key={p.id}>
                          {p.name} ({t("clickCount", { count: p.clicks })})
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
