"use client";

import { useCallback, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { BarList, type BarListItem } from "@/components/analytics/bar-list";
import { useAnalyticsResource, type Resource } from "@/components/analytics/use-analytics-resource";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getAudienceAnalytics,
  getChannelAnalytics,
  getCorrelationsAnalytics,
  type AudienceAnalytics,
  type ChannelAnalytics,
  type ChannelAnalyticsPeriod,
  type CorrelationsAnalytics,
} from "@/lib/api";

const PERIODS: readonly ChannelAnalyticsPeriod[] = ["weekly", "monthly"];

/** Nomes de marca não se traduzem; valor desconhecido aparece como veio da API. */
const PLATFORM_NAMES: Readonly<Record<string, string>> = {
  TELEGRAM: "Telegram",
  DISCORD: "Discord",
  WHATSAPP: "WhatsApp",
  WHATSAPP_ASSISTED: "WhatsApp (envio assistido)",
  INSTAGRAM: "Instagram",
  SAAS_FEED: "Feed",
  X: "X",
  TIKTOK_SHOP: "TikTok Shop",
  POSTIZ: "Postiz",
  WECHAT: "WeChat",
  WEIBO: "Weibo",
  VK: "VK",
  LINE: "LINE",
  NOTION: "Notion",
};

const DEVICE_KEYS = ["mobile", "desktop", "tablet", "other"] as const;
const DEVICE_LABEL_KEYS = {
  mobile: "deviceMobile",
  desktop: "deviceDesktop",
  tablet: "deviceTablet",
  other: "deviceOther",
} as const;

type Translate = ReturnType<typeof useTranslations<"ChannelAnalytics">>;

function platformLabel(platform: string | null, t: Translate): string {
  return platform === null ? t("noOrigin") : (PLATFORM_NAMES[platform] ?? platform);
}

function Section<T>({
  title,
  description,
  resource,
  t,
  children,
}: Readonly<{
  title: string;
  description: string;
  resource: Resource<T>;
  t: Translate;
  children: (data: T) => React.ReactNode;
}>): React.JSX.Element {
  let body: React.ReactNode;
  if (resource.status === "error") {
    body = <LoadError message={t("loadError")} onRetry={resource.retry} retryLabel={t("retry")} />;
  } else if (resource.status === "loading") {
    body = <Skeleton className="h-40 w-full" />;
  } else {
    body = children(resource.data);
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}

function TruncatedNote({ show, t }: Readonly<{ show: boolean; t: Translate }>): React.ReactNode {
  return show ? <p className="mt-3 text-xs text-muted-foreground">{t("truncatedNote")}</p> : null;
}

function ChannelsBody({
  data,
  t,
  locale,
}: Readonly<{ data: ChannelAnalytics; t: Translate; locale: string }>): React.JSX.Element {
  if (data.total === 0) {
    return <p className="py-8 text-center text-muted-foreground">{t("channelsEmpty")}</p>;
  }
  const perChannel = new Map<string | null, number>();
  for (const point of data.series) {
    perChannel.set(point.platform, (perChannel.get(point.platform) ?? 0) + point.clicks);
  }
  const items: BarListItem[] = [...perChannel.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([platform, value]) => ({
      key: platform ?? "none",
      label: platformLabel(platform, t),
      value,
    }));

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium">{t("totalClicks", { count: data.total })}</p>
      <BarList items={items} locale={locale} />
      <details>
        <summary className="cursor-pointer text-sm text-muted-foreground">
          {t("dailyTable")}
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start text-muted-foreground">
                <th scope="col" className="py-1 text-start font-medium">
                  {t("colDate")}
                </th>
                <th scope="col" className="py-1 text-start font-medium">
                  {t("colChannel")}
                </th>
                <th scope="col" className="py-1 text-end font-medium">
                  {t("colClicks")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.series.map((point) => (
                <tr key={`${point.bucket}-${point.platform ?? "none"}`}>
                  <td className="py-1">{point.bucket.slice(0, 10)}</td>
                  <td className="py-1">{platformLabel(point.platform, t)}</td>
                  <td className="py-1 text-end">{point.clicks.toLocaleString(locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <TruncatedNote show={data.truncated} t={t} />
    </div>
  );
}

function AudienceBody({
  data,
  t,
  locale,
}: Readonly<{ data: AudienceAnalytics; t: Translate; locale: string }>): React.JSX.Element {
  if (data.n === 0) {
    return <p className="py-8 text-center text-muted-foreground">{t("audienceEmpty")}</p>;
  }
  const devices: BarListItem[] = DEVICE_KEYS.filter((key) => data.devices[key] > 0).map((key) => ({
    key,
    label: t(DEVICE_LABEL_KEYS[key]),
    value: data.devices[key],
  }));
  const browsers: BarListItem[] = Object.entries(data.browsers)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({
      key: name,
      label: name === "Other" ? t("browserOther") : name,
      value,
    }));

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t("sampleSize", { count: data.n })}</p>
      <section aria-labelledby="audience-devices">
        <h3 id="audience-devices" className="mb-2 text-sm font-medium">
          {t("devicesHeading")}
        </h3>
        <BarList items={devices} locale={locale} />
      </section>
      <section aria-labelledby="audience-browsers">
        <h3 id="audience-browsers" className="mb-2 text-sm font-medium">
          {t("browsersHeading")}
        </h3>
        <BarList items={browsers} locale={locale} />
      </section>
      <TruncatedNote show={data.truncated} t={t} />
    </div>
  );
}

function CorrelationsBody({
  data,
  t,
  locale,
}: Readonly<{ data: CorrelationsAnalytics; t: Translate; locale: string }>): React.JSX.Element {
  // A API decide "suficiente"; a tela não repete o limite.
  if (!data.hourOfDay.sufficient || !data.channel.sufficient) {
    return (
      <p className="py-8 text-center text-muted-foreground">
        {t("insufficient", { count: data.hourOfDay.n })}
      </p>
    );
  }
  const hours: BarListItem[] = (data.hourOfDay.series ?? [])
    .filter((point) => point.clicks > 0)
    .map((point) => ({
      key: String(point.hour),
      label: `${String(point.hour).padStart(2, "0")}:00`,
      value: point.clicks,
    }));
  const channels: BarListItem[] = (data.channel.series ?? []).map((point) => ({
    key: point.platform ?? "none",
    label: platformLabel(point.platform, t),
    value: point.clicks,
  }));

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        {t("sampleSize", { count: data.hourOfDay.n })}
      </p>
      <section aria-labelledby="corr-hours">
        <h3 id="corr-hours" className="mb-2 text-sm font-medium">
          {t("hourHeading")}
        </h3>
        <BarList items={hours} locale={locale} />
      </section>
      <section aria-labelledby="corr-channels">
        <h3 id="corr-channels" className="mb-2 text-sm font-medium">
          {t("channelHeading")}
        </h3>
        <BarList items={channels} locale={locale} />
      </section>
      <p className="text-xs text-muted-foreground">{t("causalityNote")}</p>
      <TruncatedNote show={data.truncated} t={t} />
    </div>
  );
}

/** Página de análises por canal: período, cliques por canal, público agregado e distribuições (#308). */
export function ChannelAnalyticsView(): React.JSX.Element {
  const t = useTranslations("ChannelAnalytics");
  const locale = useLocale();
  const [period, setPeriod] = useState<ChannelAnalyticsPeriod>("weekly");

  const loadChannels = useCallback(() => getChannelAnalytics(period), [period]);
  const loadAudience = useCallback(() => getAudienceAnalytics(period), [period]);
  const loadCorrelations = useCallback(() => getCorrelationsAnalytics(period), [period]);
  const channels = useAnalyticsResource(loadChannels, `channels:${period}`);
  const audience = useAnalyticsResource(loadAudience, `audience:${period}`);
  const correlations = useAnalyticsResource(loadCorrelations, `correlations:${period}`);

  const anyLoading = [channels, audience, correlations].some((r) => r.status === "loading");

  return (
    <div className="space-y-6">
      <div>
        <p className="text-muted-foreground">{t("subtitle")}</p>
        {/* Rádios nativos: setas do teclado trocam o período sem script extra. */}
        <fieldset className="mt-4 flex flex-wrap gap-2">
          <legend className="mb-2 text-sm font-medium">{t("periodLegend")}</legend>
          {PERIODS.map((value) => (
            <label
              key={value}
              className="cursor-pointer rounded-md border border-border px-3 py-1.5 text-sm has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name="channel-analytics-period"
                value={value}
                checked={period === value}
                onChange={() => setPeriod(value)}
                className="sr-only"
              />
              {t(value)}
            </label>
          ))}
        </fieldset>
        <LiveRegion>{anyLoading ? t("liveLoading") : t("liveLoaded")}</LiveRegion>
      </div>

      <Section
        title={t("channelsTitle")}
        description={t("channelsSubtitle")}
        resource={channels}
        t={t}
      >
        {(data) => <ChannelsBody data={data} t={t} locale={locale} />}
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section
          title={t("audienceTitle")}
          description={t("audienceSubtitle")}
          resource={audience}
          t={t}
        >
          {(data) => <AudienceBody data={data} t={t} locale={locale} />}
        </Section>
        <Section
          title={t("correlationsTitle")}
          description={t("correlationsSubtitle")}
          resource={correlations}
          t={t}
        >
          {(data) => <CorrelationsBody data={data} t={t} locale={locale} />}
        </Section>
      </div>
    </div>
  );
}
