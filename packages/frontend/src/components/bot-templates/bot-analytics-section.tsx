"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { botAnalyticsApi, type BotAnalytics, type BotAnalyticsPeriod } from "./bot-templates-api";

const PERIODS: { value: BotAnalyticsPeriod; label: string }[] = [
  { value: "weekly", label: "Últimos 7 dias" },
  { value: "monthly", label: "Últimos 30 dias" },
];

const formatRatio = (value: number | null): string =>
  value === null ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Envios e cliques de cada bot pronto que o usuário ativou, no período escolhido. */
export function BotAnalyticsSection(): React.JSX.Element {
  const [period, setPeriod] = useState<BotAnalyticsPeriod>("weekly");
  const [bots, setBots] = useState<BotAnalytics[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (selected: BotAnalyticsPeriod) => {
    setBots(null);
    setError("");
    try {
      setBots(await botAnalyticsApi.list(selected));
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar a análise dos bots"));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- recarrega do backend a cada período
    void load(period);
  }, [load, period]);

  return (
    <section className="space-y-3" aria-labelledby="bot-analytics-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="bot-analytics-title" className="text-lg font-semibold">
          Desempenho dos seus bots
        </h2>
        <div className="flex gap-2">
          {PERIODS.map((p) => (
            <Button
              key={p.value}
              type="button"
              size="sm"
              variant={period === p.value ? "default" : "outline"}
              aria-pressed={period === p.value}
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      {error && <LoadError message={error} onRetry={() => void load(period)} />}

      {!bots && !error && <Skeleton className="h-32 rounded-lg" aria-label="Carregando análise" />}

      {bots?.length === 0 && (
        <p className="text-sm text-muted-foreground">Você ainda não ativou nenhum bot.</p>
      )}

      <ul className="space-y-3">
        {bots?.map((bot) => (
          <li key={bot.botTemplateId}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{bot.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <dl className="grid grid-cols-3 gap-2">
                  <div>
                    <dt className="text-muted-foreground">Envios</dt>
                    <dd className="text-lg font-semibold">{bot.sent}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Cliques</dt>
                    <dd className="text-lg font-semibold">{bot.clicks}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Cliques por envio</dt>
                    <dd className="text-lg font-semibold">{formatRatio(bot.clicksPerSent)}</dd>
                  </div>
                </dl>
                {bot.topProducts.length > 0 && (
                  <div>
                    <p className="text-muted-foreground">Produtos mais clicados</p>
                    <ol className="list-decimal pl-5">
                      {bot.topProducts.map((p) => (
                        <li key={p.id}>
                          {p.name} ({p.clicks} {p.clicks === 1 ? "clique" : "cliques"})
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
