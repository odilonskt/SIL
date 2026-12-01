"use client";

import { useEffect, useState } from "react";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { SocialConnection } from "@/components/automations/types";
import { zapiApi } from "@/components/zapi/zapi-api";
import api from "@/lib/api";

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

/** Hub de /bots: todos os tipos de bot, cada um com ícone, frase curta e situação. Leva para a página do canal. */
export function BotsHub(): React.JSX.Element {
  const [counts, setCounts] = useState<Counts | null>(null);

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
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BOT_CHANNELS.map((channel) => {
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
