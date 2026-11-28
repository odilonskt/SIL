"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { isAxiosError } from "axios";
import Link from "next/link";

import { PLATFORM_LABEL, type SocialPlatform } from "@/components/automations/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";

/** Falhas seguidas a partir das quais o bot pede atenção (o último envio bem-sucedido zera a conta). */
const ATTENTION_FAILURES = 3;

interface DashboardBot {
  connection: { id: string; platform: SocialPlatform; label: string; isActive: boolean };
  sent: number;
  consecutiveFailures: number;
  lastSentAt: string | null;
}

interface BotsSummaryResponse {
  bots: DashboardBot[];
}

type BotStatus = "active" | "paused" | "attention";

type LoadState = "loading" | "error" | "plan" | "ready";

const STATUS_LABEL: Record<BotStatus, string> = {
  active: "Ativo",
  paused: "Pausado",
  attention: "Atenção",
};

const STATUS_VARIANT: Record<BotStatus, "success" | "secondary" | "destructive"> = {
  active: "success",
  paused: "secondary",
  attention: "destructive",
};

function statusOf(bot: DashboardBot): BotStatus {
  if (!bot.connection.isActive) {
    return "paused";
  }
  return bot.consecutiveFailures >= ATTENTION_FAILURES ? "attention" : "active";
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/** Bots do painel: nome, canal, status e envios de hoje; o status é texto, não só cor. */
export function BotsStatusCard() {
  const [bots, setBots] = useState<DashboardBot[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const run = useRef({ cancelled: false });

  const load = useCallback(async (ctl: { cancelled: boolean }) => {
    setState("loading");
    try {
      const { data } = await api.get<BotsSummaryResponse>("/automation/bots/summary", {
        params: { days: 7 },
      });
      if (!ctl.cancelled) {
        setBots(data.bots);
        setState("ready");
      }
    } catch (e) {
      if (!ctl.cancelled) {
        setState(isAxiosError(e) && e.response?.status === 403 ? "plan" : "error");
      }
    }
  }, []);

  useEffect(() => {
    const ctl = { cancelled: false };
    run.current = ctl;
    void load(ctl);
    return () => {
      ctl.cancelled = true;
    };
  }, [load]);

  let body;
  if (state === "loading") {
    body = <Skeleton aria-hidden="true" className="h-24 w-full" />;
  } else if (state === "error") {
    body = (
      <LoadError
        message="Não foi possível carregar os bots."
        onRetry={() => void load(run.current)}
      />
    );
  } else if (state === "plan") {
    body = (
      <p className="text-sm text-muted-foreground">
        Os bots fazem parte de um plano pago.{" "}
        <Link href="/settings/billing" className="font-medium text-foreground underline">
          Ver planos
        </Link>
      </p>
    );
  } else if (bots.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        Nenhum bot conectado.{" "}
        <Link href="/automations" className="font-medium text-foreground underline">
          Conectar um bot
        </Link>
      </p>
    );
  } else {
    body = (
      <ul className="divide-y divide-border" aria-label="Lista de bots">
        {bots.map((bot) => {
          const status = statusOf(bot);
          return (
            <li
              key={bot.connection.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {bot.connection.label}
                </p>
                <p className="text-xs text-muted-foreground">
                  {PLATFORM_LABEL[bot.connection.platform]}
                  {bot.lastSentAt
                    ? ` · último envio ${dateFormat.format(new Date(bot.lastSentAt))}`
                    : " · sem envios"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm tabular-nums text-muted-foreground">
                  {bot.sent} envios
                </span>
                <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bots</CardTitle>
        <p className="text-sm text-muted-foreground">Últimos 7 dias</p>
      </CardHeader>
      <CardContent>
        <LiveRegion>{state === "ready" ? `${bots.length} bots carregados` : ""}</LiveRegion>
        {body}
      </CardContent>
    </Card>
  );
}
