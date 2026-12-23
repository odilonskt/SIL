"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getChannelAnalytics, type ChannelClickPoint } from "@/lib/api";

import { BlockError } from "./block-error";
import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";
import { useLoad } from "./use-load";

const ClicksChart = dynamic(() => import("./clicks-chart").then((m) => m.ClicksChart), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full" />,
});

const DAY_MS = 86_400_000;
const loadWeek = () => getChannelAnalytics("weekly");

/** Hoje e os 6 dias anteriores em UTC, somando os canais; o 8º dia (parcial) da janela fica de fora. */
export function weekSeries(series: readonly ChannelClickPoint[], now: Date) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getTime() - (6 - i) * DAY_MS).toISOString().slice(0, 10);
    const clicks = series
      .filter((point) => point.bucket.slice(0, 10) === day)
      .reduce((sum, point) => sum + point.clicks, 0);
    return { day, clicks };
  });
}

export function ClicksWeek() {
  const t = useTranslations("Overview");
  const locale = useLocale();
  const { state, retry } = useLoad(loadWeek);

  let body;
  if (state.status === "loading") {
    body = <Skeleton className="h-64 w-full" />;
  } else if (state.status === "error") {
    body = <BlockError error={state.error} message={t("clicksError")} onRetry={retry} />;
  } else {
    const format = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    const data = weekSeries(state.data.series, new Date()).map((d) => ({
      ...d,
      label: format.format(new Date(`${d.day}T00:00:00Z`)),
    }));
    const total = data.reduce((sum, d) => sum + d.clicks, 0);
    const best = data.reduce((a, b) => (b.clicks > a.clicks ? b : a), data[0]);
    const numbers = new Intl.NumberFormat(locale);
    body = (
      <>
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">{t("clicksEmpty")}</p>
        ) : (
          <>
            {/* O recharts posiciona os rótulos em LTR; o espelhamento vem de reversed/orientation. */}
            <div aria-hidden="true" dir="ltr">
              <ClicksChart data={data} rtl={locale === "ar"} clicksLabel={t("clicks")} />
            </div>
            <table className="sr-only">
              <caption>{t("clicksTable")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("day")}</th>
                  <th scope="col">{t("clicks")}</th>
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{d.label}</th>
                    <td>{numbers.format(d.clicks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="grid grid-cols-2 gap-2 text-center">
              {[
                [t("total"), numbers.format(total)],
                [t("bestDay"), best.label],
              ].map(([term, value]) => (
                <div key={term} className="rounded-lg bg-muted p-3">
                  <dt className="text-sm text-muted-foreground">{term}</dt>
                  <dd className="text-2xl font-semibold text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {state.data.truncated && (
          <p className="text-sm text-muted-foreground">{t("clicksTruncated")}</p>
        )}
      </>
    );
  }

  return (
    <Card className={CARD} aria-busy={state.status === "loading"}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle className="text-lg">{t("clicksTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("clicksPeriod")}</p>
      </CardHeader>
      <CardContent className={`${CARD_CONTENT} space-y-4`}>{body}</CardContent>
    </Card>
  );
}
