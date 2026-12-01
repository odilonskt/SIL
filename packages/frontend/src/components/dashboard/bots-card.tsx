"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { zapiApi } from "@/components/zapi/zapi-api";
import { getApiErrorStatus } from "@/lib/errors";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";
import { useLoad } from "./use-load";

/** Conectado = há conexão ativa em /zapi/connections, a mesma lista da tela /bots/whatsapp. */
export function BotsCard() {
  const t = useTranslations("DashboardHome");
  const tPlan = useTranslations("Dashboard");
  const { state, retry } = useLoad(zapiApi.listConnections);

  let body;
  if (state.status === "loading") {
    body = (
      <>
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-5 w-full" />
      </>
    );
  } else if (state.status === "error") {
    // 403 = o plano não inclui o recurso: aviso calmo, não erro (a tela /bots/whatsapp faz o mesmo).
    body =
      getApiErrorStatus(state.error) === 403 ? (
        <p className="text-sm text-muted-foreground">{tPlan("planUnavailable")}</p>
      ) : (
        <LoadError message={t("botsError")} onRetry={retry} retryLabel={t("retry")} />
      );
  } else {
    const connected = state.data.some((connection) => connection.isActive);
    body = (
      <>
        <div className="space-y-2">
          <Badge variant={connected ? "success" : "outline"}>
            {connected ? t("botsConnected") : t("botsDisconnected")}
          </Badge>
          <p className="text-sm text-muted-foreground">
            {connected ? t("botsConnectedHint") : t("botsDisconnectedHint")}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">{t("botsSafety")}</p>
      </>
    );
  }

  return (
    <Card className={CARD} aria-busy={state.status === "loading"}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle className="text-base">{t("botsTitle")}</CardTitle>
      </CardHeader>
      <CardContent className={`${CARD_CONTENT} flex flex-col items-start gap-4`}>
        {body}
        <Link href="/bots" className={`${buttonVariants({ variant: "outline" })} w-full sm:w-auto`}>
          {t("botsOpen")}
        </Link>
      </CardContent>
    </Card>
  );
}
