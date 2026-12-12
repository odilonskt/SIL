"use client";

import { Check, Loader2, Package, ThumbsDown, ThumbsUp } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import type { ChatSource } from "@/lib/chat/contract";
import type { ChatTurn, ProposedAction } from "@/lib/chat/reducer";
import { cn } from "@/lib/utils";

/** #903: o que o assistente está fazendo, em linguagem simples. */
export function StepTimeline({ steps }: Readonly<{ steps: ChatTurn["steps"] }>) {
  const t = useTranslations("Chat");
  if (steps.length === 0) {
    return null;
  }
  return (
    <ul className="space-y-1 text-xs text-muted-foreground" aria-label={t("stepsTitle")}>
      {steps.map((s, i) => (
        <li key={`${s.name}-${i}`} className="flex items-center gap-2">
          {s.status === "done" ? (
            <Check className="size-3.5 text-success" aria-hidden="true" />
          ) : (
            <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
          )}
          <span>
            {t(`tool.${s.name}`)} · {t(s.status === "done" ? "stepDone" : "stepStarted")}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** #883: cada resultado mostra de onde veio (FONTE). */
export function SourceCards({ sources }: Readonly<{ sources: ChatSource[] }>) {
  const t = useTranslations("Chat");
  if (sources.length === 0) {
    return null;
  }
  return (
    <ul className="space-y-2" aria-label={t("sourcesTitle")}>
      {sources.map((s) => (
        <li
          key={`${s.kind}-${s.id}`}
          className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-sm"
        >
          <Package className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-foreground">{s.label}</span>
            <span className="block text-xs text-muted-foreground">
              {t("source")}: {t(`sourceKind.${s.kind}`)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const PARAM_KEYS = [
  "query",
  "marketplace",
  "category",
  "productId",
  "postId",
  "scheduledAt",
] as const;

/** #887: nada executa sem Confirmar; a prévia mostra o que será feito. */
export function ActionCard({
  action,
  sources = [],
  onDecide,
}: Readonly<{
  action: ProposedAction;
  sources?: ChatSource[];
  onDecide: (actionId: string, decision: "confirm" | "cancel") => void;
}>) {
  const t = useTranslations("Chat");
  const { status } = action;
  // O contrato traz só o id do produto: mostra o nome da fonte do turno, nunca o UUID cru.
  const rows = PARAM_KEYS.flatMap((k) => {
    const raw = action.params[k];
    if (raw === undefined) {
      return [];
    }
    const plain = typeof raw === "string" || typeof raw === "number" ? String(raw) : undefined;
    const value = k === "productId" ? sources.find((s) => s.id === raw)?.label : plain;
    return value === undefined ? [] : [[k, value] as const];
  });
  const open = status === "pending" || status === "failed";
  return (
    <section
      aria-label={t("actionTitle")}
      className="space-y-3 rounded-lg border border-border bg-card p-3 text-sm"
    >
      <p className="font-medium text-foreground">{t(`tool.${action.tool}`)}</p>
      <dl className="space-y-1 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">{t(`param.${k}`)}:</dt>
            <dd className="min-w-0 break-all text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      {status === "failed" && (
        <p role="alert" className="text-xs text-destructive">
          {t("actionFailed")}
        </p>
      )}
      {open ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="h-11 sm:h-9"
            onClick={() => onDecide(action.actionId, "confirm")}
          >
            {t("confirm")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-11 sm:h-9"
            onClick={() => onDecide(action.actionId, "cancel")}
          >
            {t("cancel")}
          </Button>
        </div>
      ) : (
        <p role="status" className="text-xs text-muted-foreground">
          {t(`actionStatus.${status}`)}
        </p>
      )}
    </section>
  );
}

/** #908: aviso de IA e 👍/👎 por resposta. */
export function Feedback({
  value,
  onRate,
}: Readonly<{ value?: "up" | "down"; onRate: (v: "up" | "down") => void }>) {
  const t = useTranslations("Chat");
  const btn = (v: "up" | "down", label: string, Icon: typeof ThumbsUp) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={value === v}
      onClick={() => onRate(v)}
      className={cn("size-11 sm:size-8", value === v && "bg-accent text-accent-foreground")}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      <span>{t("aiNotice")}</span>
      {btn("up", t("feedbackUp"), ThumbsUp)}
      {btn("down", t("feedbackDown"), ThumbsDown)}
      {value && <span role="status">{t("feedbackThanks")}</span>}
    </div>
  );
}
