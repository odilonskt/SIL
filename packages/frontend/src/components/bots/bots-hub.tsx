"use client";

import { useEffect, useState } from "react";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { SocialConnection } from "@/components/automations/types";
import { zapiApi } from "@/components/zapi/zapi-api";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

import { BOT_CHANNELS, type BotChannel } from "./bot-channels";

/** Quantos bots estão conectados em cada canal. `null` = não deu para saber (ex.: plano sem o recurso). */
type Counts = Partial<Record<string, number | null>>;

async function loadCounts(): Promise<Counts> {
  const [auto, zapi] = await Promise.allSettled([
    api.get<SocialConnection[]>("/automation/connections"),
    zapiApi.listConnections(),
  ]);
  const counts: Counts = {};
  for (const channel of BOT_CHANNELS) {
    if (channel.usesZapi) {
      counts[channel.key] = zapi.status === "fulfilled" ? zapi.value.length : null;
    } else if (channel.platform) {
      const platform = channel.platform;
      counts[channel.key] =
        auto.status === "fulfilled"
          ? auto.value.data.filter((c) => c.platform === platform).length
          : null;
    }
  }
  return counts;
}

function statusText(channel: BotChannel, counts: Counts | null): string {
  if (counts === null) {
    return "Carregando…";
  }
  const count = counts[channel.key];
  if (count === undefined) {
    return "";
  }
  if (count === null) {
    return "Indisponível no seu plano";
  }
  if (count === 0) {
    return "Nenhum conectado ainda";
  }
  return count === 1 ? "1 conectado" : `${count} conectados`;
}

type HubFilter = "all" | "connected" | "toConnect";

const HUB_FILTERS: readonly { key: HubFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "connected", label: "Já conectados" },
  { key: "toConnect", label: "Para conectar" },
];

function matches(filter: HubFilter, channel: BotChannel, counts: Counts | null): boolean {
  if (filter === "all") {
    return true;
  }
  const count = counts?.[channel.key];
  return filter === "connected" ? (count ?? 0) > 0 : count === 0;
}

/** Hub de /bots: todos os tipos de bot, cada um com ícone, frase curta e situação. Leva para a página do canal. */
export function BotsHub(): React.JSX.Element {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [filter, setFilter] = useState<HubFilter>("all");

  useEffect(() => {
    let cancelled = false;
    void loadCounts().then((loaded) => {
      if (!cancelled) {
        setCounts(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = BOT_CHANNELS.filter((channel) => matches(filter, channel, counts));

  return (
    <section aria-labelledby="bots-hub-title" className="mx-auto max-w-5xl space-y-4">
      <div className="space-y-1">
        <h2 id="bots-hub-title" className="text-lg font-semibold">
          Escolha o canal
        </h2>
        <p className="text-sm text-muted-foreground">
          Cada canal é um bot separado. Conecte um e acompanhe os envios na própria página.
        </p>
      </div>
      <div role="group" aria-label="Filtrar canais" className="flex flex-wrap gap-2">
        {HUB_FILTERS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            disabled={counts === null && key !== "all"}
            onClick={() => setFilter(key)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              filter === key
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted/50"
            )}
          >
            {label}
            {counts !== null &&
              ` (${BOT_CHANNELS.filter((channel) => matches(key, channel, counts)).length})`}
          </button>
        ))}
      </div>
      {visible.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          Nenhum canal nesta lista. Escolha &quot;Todos&quot; para ver as opções.
        </p>
      )}
      <ul className="stagger-in grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((channel) => {
          const Icon = channel.icon;
          const status = statusText(channel, counts);
          return (
            <li key={channel.key}>
              <Link
                href={channel.href}
                className="group flex min-h-11 items-start gap-4 rounded-lg border border-border bg-background p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted"
                >
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block font-medium">{channel.title}</span>
                  <span className="block text-sm text-muted-foreground">{channel.description}</span>
                  {status && <span className="block text-xs text-muted-foreground">{status}</span>}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
