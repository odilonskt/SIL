"use client";

import { useEffect, useMemo, useState } from "react";

import { Check, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { CARD, CARD_CONTENT, CARD_HEADER } from "@/components/dashboard/card-styles";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAnalytics } from "@/hooks/useAnalytics";
import type { UserStats } from "@/lib/api";
import { cn } from "@/lib/utils";

type StepKey = "credentials" | "link" | "channel" | "compose" | "automation" | "clicks";

interface Step {
  readonly key: StepKey;
  readonly href: string;
  /** Quando existe, o passo é marcado sozinho pelos números do painel (sem chamada nova à API). */
  readonly auto?: (stats: UserStats) => boolean;
}

/** Ordem do tutorial (docs/tutorial): configurar, gerar o link, conectar, montar, automatizar, medir. */
export const ONBOARDING_STEPS: readonly Step[] = [
  { key: "credentials", href: "/settings/credentials" },
  { key: "link", href: "/affiliate-links", auto: (s) => s.totalLinks > 0 },
  { key: "channel", href: "/automations" },
  { key: "compose", href: "/compose" },
  { key: "automation", href: "/automations", auto: (s) => s.totalCampaigns > 0 },
  { key: "clicks", href: "/reports", auto: (s) => s.totalClicks > 0 },
];

interface Saved {
  readonly hidden: boolean;
  readonly done: readonly StepKey[];
}

const EMPTY: Saved = { hidden: false, done: [] };

// Preferência leve por pessoa e navegador: pode sumir (aba anônima, outro aparelho) sem perder nada importante.
function storageKey(userId: string) {
  return `sil:onboarding:${userId}`;
}

function read(userId: string): Saved {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) {
      return EMPTY;
    }
    const parsed = JSON.parse(raw) as { hidden?: unknown; done?: unknown };
    const keys = new Set<string>(ONBOARDING_STEPS.map((s) => s.key));
    const done: unknown[] = Array.isArray(parsed.done) ? (parsed.done as unknown[]) : [];
    return {
      hidden: parsed.hidden === true,
      done: done.filter((k): k is StepKey => typeof k === "string" && keys.has(k)),
    };
  } catch {
    return EMPTY;
  }
}

function write(userId: string, value: Saved) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(value));
  } catch {
    // Sem storage (modo privado, cota): o checklist só não lembra a escolha.
  }
}

/**
 * Primeiros passos no topo do painel. Usa os números que o painel já carrega (`AnalyticsProvider`) para marcar
 * sozinho o que dá para provar (link gerado, automação criada, clique recebido); os outros a pessoa marca.
 * Some quando ela oculta. Nada aqui fala de venda ou comissão: só do que a plataforma faz.
 */
export function OnboardingChecklist() {
  const t = useTranslations("Onboarding");
  const { user } = useAuth();
  const { stats } = useAnalytics();
  const userId = user?.id;
  const [saved, setSaved] = useState<Saved | null>(null);

  useEffect(() => {
    setSaved(userId ? read(userId) : null);
  }, [userId]);

  const steps = useMemo(
    () =>
      ONBOARDING_STEPS.map((step) => {
        const byData = Boolean(stats && step.auto?.(stats));
        const manual = saved?.done.includes(step.key) ?? false;
        return {
          key: step.key,
          href: step.href,
          canAuto: Boolean(step.auto),
          done: byData || manual,
        };
      }),
    [stats, saved]
  );

  if (!userId || !saved || saved.hidden) {
    return null;
  }

  const update = (next: Saved) => {
    setSaved(next);
    write(userId, next);
  };
  const toggle = (key: StepKey) => {
    const done = saved.done.includes(key)
      ? saved.done.filter((k) => k !== key)
      : [...saved.done, key];
    update({ ...saved, done });
  };

  const total = steps.length;
  const doneCount = steps.filter((s) => s.done).length;
  const nextKey = steps.find((s) => !s.done)?.key;

  return (
    <Card className={CARD} aria-labelledby="onboarding-title">
      <CardHeader
        className={cn(CARD_HEADER, "flex flex-row items-start justify-between gap-4 space-y-0")}
      >
        <div className="space-y-1">
          <CardTitle id="onboarding-title" className="text-lg">
            {t("title")}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {doneCount === total ? t("allDone") : t("subtitle")}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label={t("hide")}
          onClick={() => update({ ...saved, hidden: true })}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent className={cn(CARD_CONTENT, "space-y-4")}>
        <div>
          <p className="text-sm font-medium text-foreground" id="onboarding-progress">
            {t("progress", { done: doneCount, total })}
          </p>
          <div
            role="progressbar"
            aria-labelledby="onboarding-progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={doneCount}
            className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
              style={{ width: `${(doneCount / total) * 100}%` }}
            />
          </div>
        </div>

        {/* @container: o passo vira linha quando o cartão tem largura, não a janela (com a barra lateral aberta, 768 px apertava o texto). */}
        <ol className="@container divide-y divide-border rounded-xl border border-border">
          {steps.map((step, index) => {
            const isNext = step.key === nextKey;
            const title = t(`steps.${step.key}.title`);
            return (
              <li
                key={step.key}
                className={cn(
                  "flex flex-col gap-3 p-3 @sm:p-4 @2xl:flex-row @2xl:items-center @2xl:justify-between",
                  isNext && "bg-muted/60"
                )}
                aria-current={isNext ? "step" : undefined}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                      step.done
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground"
                    )}
                    aria-hidden="true"
                  >
                    {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  <div>
                    <p
                      className={cn(
                        "font-medium text-foreground",
                        step.done && "text-muted-foreground line-through"
                      )}
                    >
                      {title}
                      {step.done ? <span className="sr-only"> ({t("doneLabel")})</span> : null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t(`steps.${step.key}.description`)}
                    </p>
                    {step.canAuto && !step.done ? (
                      <p className="mt-1 text-xs text-muted-foreground">{t("autoHint")}</p>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 ps-9 @2xl:flex-nowrap @2xl:ps-0">
                  {step.canAuto ? null : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`${step.done ? t("undo") : t("markDone")}: ${title}`}
                      onClick={() => toggle(step.key)}
                    >
                      {step.done ? t("undo") : t("markDone")}
                    </Button>
                  )}
                  <Link
                    href={step.href}
                    aria-label={`${t("open")}: ${title}`}
                    className={cn(
                      buttonVariants({ variant: isNext ? "default" : "outline", size: "sm" }),
                      "gap-1"
                    )}
                  >
                    {t("open")}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ol>

        <Link
          href="/docs/tutorial"
          className="inline-flex items-center text-sm font-semibold pointer-coarse:min-h-11 text-foreground underline underline-offset-4 hover:no-underline"
        >
          {t("tutorial")}
        </Link>
      </CardContent>
    </Card>
  );
}
