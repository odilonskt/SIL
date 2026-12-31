"use client";

import { useEffect, useSyncExternalStore } from "react";

import { Check } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorStatus } from "@/lib/errors";
import {
  once,
  readApiKeys,
  readMarketplaceTags,
  readSalesPosts,
  readSocialConnections,
  readStats,
  readSubscription,
  readZapiConnections,
} from "@/lib/shared-reads";
import { cn } from "@/lib/utils";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";
import { useLoad } from "./use-load";

const STEPS = [
  { key: "affiliate", href: "/affiliate-links" },
  { key: "plan", href: "/settings/billing" },
  { key: "ai", href: "/settings/mcp" },
  { key: "channel", href: "/bots" },
  { key: "promotion", href: "/compose" },
] as const;

const PLANS_HREF = "/settings/billing";

/** Cada passo vem de dados reais da conta; o que não puder ser lido conta como "pendente", nunca como feito. */
const loadGuide = once(async () => {
  let channelLocked = false;
  const [tags, auto, stats, posts, zapi, account, keys] = await Promise.all([
    readMarketplaceTags(),
    // 403 = plano sem automação: o guia continua e o passo do canal aponta para os planos.
    readSocialConnections().catch((error: unknown) => {
      if (getApiErrorStatus(error) !== 403) {
        throw error;
      }
      channelLocked = true;
      return [];
    }),
    readStats(),
    readSalesPosts().catch(() => []),
    // 403 = plano sem WhatsApp em grupos: não impede os outros canais.
    readZapiConnections().catch(() => []),
    // Sem resposta, o passo fica pendente; o resto do guia continua.
    readSubscription().catch(() => null),
    readApiKeys().catch(() => []),
  ]);
  const tier = account?.subscription?.plan.tier;
  return {
    done: [
      tags.length > 0,
      Boolean(tier) && tier !== "FREE",
      // "IA conectada" = uma chave ativa que já foi usada.
      keys.some((key) => !key.revokedAt && key.lastUsedAt),
      auto.some((c) => c.isActive) || zapi.some((c) => c.isActive),
      stats.totalLinks > 0 || posts.length > 0,
    ],
    channelLocked,
  };
});

/** Uma leitura só para o guia e a faixa: um "tentar de novo" atualiza os dois. */
export const useGuide = () => useLoad(loadGuide);
type Guide = ReturnType<typeof useGuide>;

/** Faixa "Próximo passo": some quando não há o que fazer (ou não deu para saber). */
export function NextStep({ guide: { state } }: { readonly guide: Guide }) {
  const t = useTranslations("GettingStarted");
  const tOverview = useTranslations("Overview");
  const tPlan = useTranslations("Dashboard");
  const tHome = useTranslations("DashboardHome");
  const step = state.status === "ready" ? STEPS[state.data.done.findIndex((d) => !d)] : undefined;
  if (state.status !== "ready" || !step) {
    return null;
  }
  const locked = step.key === "channel" && state.data.channelLocked;
  return (
    <aside
      aria-label={tOverview("nextStep")}
      className="flex flex-col gap-3 rounded-lg border border-dashed border-input p-card sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <p className="text-xs font-semibold text-muted-foreground">{tOverview("nextStep")}</p>
        <p className="text-foreground">{t(`${step.key}.title`)}</p>
        {locked && <p className="text-sm text-muted-foreground">{tPlan("planUnavailable")}</p>}
      </div>
      <Link
        href={locked ? PLANS_HREF : step.href}
        className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
      >
        {locked ? tHome("quickPlans") : t(`${step.key}.cta`)}
      </Link>
    </aside>
  );
}

const storageKey = (userId: string): string => `sil:getting-started-dismissed:${userId}`;

const listeners = new Set<() => void>();
const subscribe = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
function readDismissed(userId?: string): boolean | null {
  if (!userId) {
    return null;
  }
  try {
    return window.localStorage.getItem(storageKey(userId)) === "1";
  } catch {
    return false;
  }
}

function markDismissed(userId: string): void {
  try {
    window.localStorage.setItem(storageKey(userId), "1");
  } catch {
    // Sem armazenamento: o guia volta na próxima visita.
  }
  listeners.forEach((l) => l());
}

/** Guia de início: some quando dispensado (por usuário, no navegador) ou com todos os passos feitos. */
export function GettingStarted({ guide: { state, retry } }: { readonly guide: Guide }) {
  const t = useTranslations("GettingStarted");
  const tPlan = useTranslations("Dashboard");
  const tHome = useTranslations("DashboardHome");
  const { user } = useAuth();
  // Servidor e hidratação veem `null` (nada piscando); o cliente lê o localStorage.
  const dismissed = useSyncExternalStore(
    subscribe,
    () => readDismissed(user?.id),
    () => null
  );
  const allDone = state.status === "ready" && state.data.done.every(Boolean);

  // Concluído vale como dispensado: na próxima visita não há esqueleto que some e empurra a página.
  useEffect(() => {
    if (allDone && user) {
      markDismissed(user.id);
    }
  }, [allDone, user]);

  if (dismissed === null || dismissed || allDone) {
    return null;
  }

  const dismiss = (): void => {
    if (user) {
      markDismissed(user.id);
    }
  };

  const done = state.status === "ready" ? state.data.done : [];
  const doneCount = done.filter(Boolean).length;
  const currentIndex = state.status === "ready" ? done.findIndex((d) => !d) : -1;

  let body;
  if (state.status === "loading") {
    body = (
      <>
        <Skeleton className="h-2 w-full" />
        {/* Mesma altura dos passos reais (~110 px) para o painel não saltar quando os dados chegam. */}
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </>
    );
  } else if (state.status === "error") {
    body = <LoadError message={t("error")} onRetry={retry} retryLabel={t("retry")} />;
  } else {
    body = (
      <>
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">
            {t("progress", { done: doneCount, total: STEPS.length })}
          </p>
          <Progress
            value={(doneCount / STEPS.length) * 100}
            aria-label={t("progress", { done: doneCount, total: STEPS.length })}
          />
        </div>
        <ol className="space-y-3">
          {STEPS.map((step, index) => {
            const isDone = done[index];
            const isCurrent = index === currentIndex;
            const locked =
              step.key === "channel" && state.status === "ready" && state.data.channelLocked;
            return (
              <li
                key={step.key}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-start",
                  isCurrent ? "border-primary bg-accent" : "border-border"
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                      isDone && "border-primary bg-primary text-primary-foreground",
                      !isDone && isCurrent && "border-accent-foreground text-accent-foreground",
                      !isDone && !isCurrent && "border-border text-muted-foreground"
                    )}
                  >
                    {isDone ? <Check className="size-3.5" /> : index + 1}
                  </span>
                  <div className="space-y-1">
                    {/* O destaque é neon nos dois temas: texto escuro sobre ele (o foreground do tema escuro é claro). */}
                    <p
                      className={cn(
                        "font-medium",
                        isCurrent ? "text-accent-foreground" : "text-foreground"
                      )}
                    >
                      {t(`${step.key}.title`)}
                    </p>
                    <p
                      className={cn(
                        "text-sm",
                        isCurrent ? "text-accent-foreground" : "text-muted-foreground"
                      )}
                    >
                      {t(`${step.key}.hint`)}
                      {locked && !isDone && ` ${tPlan("planUnavailable")}`}
                    </p>
                    {isDone && <Badge variant="success">{t("done")}</Badge>}
                  </div>
                </div>
                {!isDone && (
                  <Link
                    href={locked ? PLANS_HREF : step.href}
                    className={cn(buttonVariants({ variant: "outline" }), "min-h-11 shrink-0")}
                  >
                    {locked ? tHome("quickPlans") : t(`${step.key}.cta`)}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </>
    );
  }

  return (
    <Card className={CARD} aria-busy={state.status === "loading"}>
      <CardHeader className={cn(CARD_HEADER, "flex-row items-start justify-between gap-4")}>
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-base">{t("title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11 min-w-11"
          onClick={dismiss}
        >
          {t("dismiss")}
        </Button>
      </CardHeader>
      <CardContent className={cn(CARD_CONTENT, "space-y-4")}>{body}</CardContent>
    </Card>
  );
}
