"use client";

import { useState } from "react";

import { Check, Loader2, Package, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  FEEDBACK_COMMENT_MAX,
  FEEDBACK_REASONS,
  type ChatFeedback,
  type ChatSource,
  type FeedbackReason,
} from "@/lib/chat/contract";
import type { ChatTurn, ProposedAction } from "@/lib/chat/reducer";
import { cn } from "@/lib/utils";

/** #903: o que o assistente está fazendo, em linguagem simples, com duração, erro e detalhe. */
export function StepTimeline({
  steps,
  sources = [],
  onRetry,
}: Readonly<{ steps: ChatTurn["steps"]; sources?: ChatSource[]; onRetry?: () => void }>) {
  const t = useTranslations("Chat");
  const format = useFormatter();
  if (steps.length === 0) {
    return null;
  }
  return (
    <ul className="space-y-1 text-xs text-muted-foreground" aria-label={t("stepsTitle")}>
      {steps.map((s, i) => (
        <li key={`${s.name}-${i}`} className="space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            {s.status === "done" && <Check className="size-3.5 text-success" aria-hidden="true" />}
            {s.status === "started" && (
              <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
            )}
            {s.status === "error" && <X className="size-3.5 text-destructive" aria-hidden="true" />}
            <span>
              {t(`tool.${s.name}`)} · {t(`step.${s.status}`)}
              {s.durationMs !== undefined &&
                ` · ${t("stepDuration", {
                  seconds: format.number(s.durationMs / 1000, { maximumFractionDigits: 1 }),
                })}`}
            </span>
            {s.status === "error" && onRetry && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-11 sm:h-8"
                onClick={onRetry}
              >
                {t("retry")}
              </Button>
            )}
          </span>
          {s.status === "error" && (
            <span role="alert" className="block text-destructive">
              {t("stepErrorMsg")}
            </span>
          )}
          {s.status === "done" && sources.length > 0 && (
            <details className="ps-5">
              <summary className="cursor-pointer">{t("stepDetail")}</summary>
              <span className="block">
                {t("source")}:{" "}
                {[...new Set(sources.map((x) => t(`sourceKind.${x.kind}`)))].join(", ")}
              </span>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

/** #883: cartão de produto com imagem, título, preço, loja e fonte; nunca promete venda. */
export function SourceCards({
  sources,
  onUse,
}: Readonly<{ sources: ChatSource[]; onUse?: (s: ChatSource) => void }>) {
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
          {s.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- miniatura externa pequena, tamanho fixo
            <img
              src={s.imageUrl}
              alt=""
              width={48}
              height={48}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="size-12 shrink-0 rounded-md object-cover"
            />
          ) : (
            <Package className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block break-words font-medium text-foreground">{s.label}</span>
            {(s.price ?? s.store) && (
              <span className="block break-words text-xs text-foreground">
                {[s.price, s.store].filter(Boolean).join(" · ")}
              </span>
            )}
            <span className="block text-xs text-muted-foreground">
              {t("source")}: {t(`sourceKind.${s.kind}`)}
            </span>
            {s.kind === "product" && onUse && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2 h-11 sm:h-8"
                onClick={() => onUse(s)}
              >
                {t("useProduct")}
                <span className="sr-only"> {s.label}</span>
              </Button>
            )}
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
  onUndo,
  undoFailed = false,
}: Readonly<{
  action: ProposedAction;
  sources?: ChatSource[];
  onDecide: (actionId: string, decision: "confirm" | "cancel") => void;
  onUndo?: (actionId: string) => void;
  undoFailed?: boolean;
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
      <p className="text-xs text-muted-foreground">
        {t(status === "pending" || status === "failed" ? "actionSummaryAsk" : "actionSummary")}
      </p>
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
        <div className="space-y-2">
          <p role="status" className="text-xs text-muted-foreground">
            {t(`actionStatus.${status}`)}
          </p>
          {status === "confirmed" && onUndo && (
            <Button
              size="sm"
              variant="outline"
              className="h-11 sm:h-9"
              onClick={() => onUndo(action.actionId)}
            >
              {t("undo")}
            </Button>
          )}
          {undoFailed && status === "confirmed" && (
            <p role="alert" className="text-xs text-destructive">
              {t("undoFailed")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** #908: aviso de IA, 👍/👎 por resposta e, no 👎, motivo opcional. Depois de enviar, fica travado. */
export function Feedback({
  value,
  onRate,
}: Readonly<{ value?: "up" | "down"; onRate: (f: ChatFeedback) => void }>) {
  const t = useTranslations("Chat");
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<FeedbackReason | undefined>();
  const [comment, setComment] = useState("");
  const sent = value !== undefined;
  const btn = (v: "up" | "down", label: string, Icon: typeof ThumbsUp) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={value === v}
      aria-expanded={v === "down" ? asking : undefined}
      disabled={sent}
      onClick={() => (v === "up" ? onRate({ value: "up" }) : setAsking(true))}
      className={cn("size-11 sm:size-8", value === v && "bg-accent text-accent-foreground")}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-1">
        <span>{t("aiNotice")}</span>
        {btn("up", t("feedbackUp"), ThumbsUp)}
        {btn("down", t("feedbackDown"), ThumbsDown)}
        {sent && <span role="status">{t("feedbackThanks")}</span>}
      </div>
      {asking && !sent && (
        <fieldset className="space-y-2 rounded-lg border border-border p-3">
          <legend className="px-1 text-foreground">{t("feedbackReasonTitle")}</legend>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_REASONS.map((r) => (
              <Button
                key={r}
                type="button"
                size="sm"
                variant="outline"
                aria-pressed={reason === r}
                className={cn("h-11 sm:h-8", reason === r && "bg-accent text-accent-foreground")}
                onClick={() => setReason(r)}
              >
                {t(`feedbackReason.${r}`)}
              </Button>
            ))}
          </div>
          <label className="block">
            <span className="sr-only">{t("feedbackComment")}</span>
            <input
              value={comment}
              maxLength={FEEDBACK_COMMENT_MAX}
              placeholder={t("feedbackComment")}
              onChange={(e) => setComment(e.target.value)}
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
            />
          </label>
          <p>{t("feedbackPrivacy")}</p>
          <Button
            type="button"
            size="sm"
            className="h-11 sm:h-8"
            onClick={() => onRate({ value: "down", reason, comment: comment.trim() || undefined })}
          >
            {t(reason ? "feedbackSend" : "feedbackSkip")}
          </Button>
        </fieldset>
      )}
    </div>
  );
}
