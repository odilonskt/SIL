"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { BotActivationWizard } from "./bot-activation-wizard";
import { BotAnalyticsSection } from "./bot-analytics-section";
import { botTemplatesApi, type BotTemplate, type BotUsage } from "./bot-templates-api";

/** Galeria de bots prontos que a conta e o plano liberam. Texto, filtros e limites vêm da API. */
export function BotGalleryPage(): React.JSX.Element {
  const t = useTranslations("BotTemplates.gallery");
  const tState = useTranslations("ScreenStates");
  const tPlatform = useTranslations("Platforms");
  const [bots, setBots] = useState<BotTemplate[] | null>(null);
  const [usage, setUsage] = useState<BotUsage | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<BotTemplate | null>(null);

  const load = useCallback(async () => {
    try {
      const [loadedBots, loadedUsage] = await Promise.all([
        botTemplatesApi.list(),
        botTemplatesApi.usage(),
      ]);
      setBots(loadedBots);
      setUsage(loadedUsage);
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err, t("loadError")));
    }
  }, [t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial; mesmo padrão das outras telas
    void load();
  }, [load]);

  if (selected) {
    return (
      <div className="mx-auto max-w-3xl">
        <BotActivationWizard
          bot={selected}
          onCancel={() => setSelected(null)}
          onActivated={() => void load()}
        />
      </div>
    );
  }

  if (!bots && !error) {
    return <Skeleton className="mx-auto h-40 max-w-3xl rounded-lg" />;
  }

  const full = usage !== null && usage.used >= usage.limit;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {error && (
        <LoadError message={error} onRetry={() => void load()} retryLabel={tState("retry")} />
      )}

      {usage && (
        <Alert>
          <AlertDescription>
            {usage.limit === 0
              ? t("planNone")
              : t("planUsage", { used: usage.used, limit: usage.limit })}
          </AlertDescription>
        </Alert>
      )}

      {bots?.length === 0 && !error && (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      )}

      <ul className="stagger-in space-y-4">
        {bots?.map((bot) => (
          <li key={bot.id}>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{bot.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">{bot.description}</p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{t("every", { minutes: bot.intervalMinutes })}</Badge>
                  {bot.minDiscountPercent != null && (
                    <Badge variant="outline">
                      {t("minDiscount", { percent: bot.minDiscountPercent })}
                    </Badge>
                  )}
                  {bot.platforms.map((p) => (
                    <Badge key={p} variant="secondary">
                      {tPlatform(p)}
                    </Badge>
                  ))}
                </div>
                <Button
                  disabled={usage === null || usage.limit === 0 || full}
                  onClick={() => setSelected(bot)}
                >
                  {t("use")}
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      <BotAnalyticsSection />
    </div>
  );
}
