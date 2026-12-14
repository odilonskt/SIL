"use client";

import { useEffect, useRef, useState } from "react";

import { Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LiveRegion } from "@/components/ui/live-region";
import type { ChatClient } from "@/lib/chat/client";
import {
  CHAT_MAX_MESSAGE_LENGTH,
  MONTHLY_QUOTA_ERROR_CODE,
  QUOTA_ERROR_CODE,
} from "@/lib/chat/contract";
import { useChat } from "@/lib/chat/use-chat";
import { cn } from "@/lib/utils";

import { ActionCard, Feedback, SourceCards, StepTimeline } from "./chat-cards";
import { FunnelCard, PromoCard, ScriptsHome } from "./chat-flows";
import { TrialCard } from "./trial-card";

export function ChatWindow({ client }: Readonly<{ client?: ChatClient }>) {
  const t = useTranslations("Chat");
  const {
    canConfirm,
    state,
    retryAt,
    reset,
    busy,
    exhausted,
    trialUsed,
    send,
    retry,
    decide,
    undo,
    undoFailed,
    publish,
    rate,
  } = useChat(client);
  const [draft, setDraft] = useState("");
  const [trialDismissed, setTrialDismissed] = useState(false);
  const format = useFormatter();
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => input.current?.focus(), []);
  // Contagem regressiva do 429: 1 tick por segundo só enquanto há espera.
  useEffect(() => {
    if (retryAt === null || retryAt <= Date.now()) {
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [retryAt]);
  const waitSeconds = retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000));
  const waiting = waitSeconds > 0;
  // Só acompanha a resposta se a pessoa está no fim; se ela subiu para ler, não puxa de volta.
  const stick = useRef(true);
  useEffect(() => {
    if (stick.current) {
      end.current?.scrollIntoView?.({ block: "end" });
    }
  }, [state.turns, state.status]);

  const submit = (text: string) => {
    send(text);
    setDraft("");
    input.current?.focus();
  };
  const quotaError = state.errorCode === MONTHLY_QUOTA_ERROR_CODE;
  let errorKey: "errorSession" | "quotaEmpty" | "errorGeneric" = "errorGeneric";
  if (state.errorCode === "session_expired") {
    errorKey = "errorSession";
  } else if (state.errorCode === QUOTA_ERROR_CODE) {
    errorKey = "quotaEmpty";
  }
  const showQuotaEnd = exhausted || quotaError || trialUsed;
  const blocked = showQuotaEnd || waiting;
  const remaining = state.quota ? Math.max(0, state.quota.limit - state.quota.used) : null;
  const resets = state.quota?.resetsAt
    ? format.dateTime(new Date(state.quota.resetsAt), { day: "numeric", month: "short" })
    : null;
  const low =
    remaining !== null &&
    state.quota !== null &&
    remaining > 0 &&
    remaining <= Math.max(1, Math.ceil(state.quota.limit * 0.2));
  const [truncated, setTruncated] = useState(false);
  // Fala só o essencial: "pensando", o fim da resposta e a espera em blocos de 10 s (nunca a cada delta/segundo).
  let waitBucket = waitSeconds > 0 ? 10 : 0;
  if (waitSeconds > 10) {
    waitBucket = Math.ceil(waitSeconds / 10) * 10;
  }
  const lastStep = state.turns.at(-1)?.steps.at(-1);
  let live = "";
  if (waiting) {
    live = t("waitNotice", { seconds: waitBucket });
  } else if (state.status === "streaming" && lastStep?.status === "started") {
    live = [t(`tool.${lastStep.name}`), t("step.started")].join(": "); // 1 anúncio por passo, nunca por trecho
  } else if (state.status === "thinking") {
    live = t("thinking");
  } else if (state.status === "idle" && state.turns.at(-1)?.role === "assistant") {
    live = t("answerReady");
  }
  let counterNote = "";
  if (truncated) {
    counterNote = t("pasteTruncated", { max: CHAT_MAX_MESSAGE_LENGTH });
  } else if (draft.length >= CHAT_MAX_MESSAGE_LENGTH * 0.9) {
    counterNote = t("counterNear", { count: draft.length, max: CHAT_MAX_MESSAGE_LENGTH });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
        aria-busy={busy}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        {state.turns.length > 0 && (
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" className="h-11 sm:h-9" onClick={reset}>
              {t("newChat")}
            </Button>
          </div>
        )}
        {state.turns.length === 0 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-foreground">{t("welcomeTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("welcomeBody")}</p>
            </div>
            <p className="text-xs text-muted-foreground">{t("aiFirstNotice")}</p>
            <ScriptsHome access={state.access} disabled={blocked} onStart={submit} />
          </div>
        )}

        {/* Respostas em streaming: região educada, sem ler cada pedaço. */}
        <div
          role="log"
          aria-live={state.status === "streaming" ? "off" : "polite"}
          className="space-y-4"
        >
          {state.turns.map((turn) =>
            turn.role === "user" ? (
              <div key={turn.id} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground">
                  <span className="sr-only">{t("you")}: </span>
                  {turn.text}
                </p>
              </div>
            ) : (
              <div key={turn.id} className="max-w-[92%] space-y-2">
                <StepTimeline steps={turn.steps} sources={turn.sources} onRetry={retry} />
                {turn.text && (
                  // Texto puro: React escapa; nunca HTML vindo do modelo.
                  <p className="whitespace-pre-wrap break-words rounded-2xl bg-muted px-3 py-2 text-sm text-foreground">
                    <span className="sr-only">{t("assistant")}: </span>
                    {turn.text}
                  </p>
                )}
                <SourceCards
                  sources={turn.sources}
                  onUse={(src) => submit(t("useProductPrompt", { name: src.label }))}
                />
                {turn.funnel && <FunnelCard funnel={turn.funnel} onNext={submit} />}
                {turn.promo && (
                  <PromoCard promo={turn.promo} publish={canConfirm ? publish : undefined} />
                )}
                {(canConfirm ? turn.actions : []).map((a) => (
                  <ActionCard
                    key={a.actionId}
                    action={a}
                    sources={turn.sources}
                    onDecide={(id, d) => void decide(id, d)}
                    onUndo={(id) => void undo(id)}
                    undoFailed={undoFailed === a.actionId}
                  />
                ))}
                {state.status !== "streaming" || turn !== state.turns.at(-1) ? (
                  <Feedback value={turn.feedback} onRate={(f) => rate(turn.id, f)} />
                ) : null}
              </div>
            )
          )}
        </div>

        {state.status === "thinking" && (
          <p className="flex items-center gap-1 text-sm text-muted-foreground" aria-hidden="true">
            <span>{t("thinking")}</span>
            <span className="inline-flex gap-0.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-pulse"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </span>
          </p>
        )}

        {waiting && (
          <Alert>
            <AlertDescription aria-hidden="true">
              {t("waitNotice", { seconds: waitSeconds })}
            </AlertDescription>
          </Alert>
        )}
        {state.status === "error" && !quotaError && !waiting && (
          <Alert variant="destructive" className="flex items-center justify-between gap-3">
            <AlertDescription>{t(errorKey)}</AlertDescription>
            <Button size="sm" variant="outline" className="h-11 sm:h-9" onClick={retry}>
              {t("retry")}
            </Button>
          </Alert>
        )}
        {trialUsed && state.access && (
          <TrialCard
            upgrade={state.access.upgrade}
            dismissed={trialDismissed}
            onDismiss={() => setTrialDismissed(true)}
          />
        )}
        {(exhausted || quotaError) && (
          <Alert role="status">
            <AlertDescription>
              {resets ? t("quotaEmptyWhen", { when: resets }) : t("quotaMonthEmpty")}
            </AlertDescription>
          </Alert>
        )}
        <div ref={end} />
      </div>

      <LiveRegion message={live} />

      <form
        className="space-y-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={input}
            value={draft}
            rows={2}
            maxLength={CHAT_MAX_MESSAGE_LENGTH}
            disabled={blocked}
            aria-label={t("placeholder")}
            placeholder={t("placeholder")}
            aria-describedby="chat-counter"
            onChange={(e) => {
              setTruncated(false);
              setDraft(e.target.value);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text").length;
              if (draft.length + pasted > CHAT_MAX_MESSAGE_LENGTH) {
                setTruncated(true);
              }
            }}
            onKeyDown={(e) => {
              // Enter envia; Shift+Enter quebra linha; não envia no meio de uma composição (IME).
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit(draft);
              }
            }}
            className="min-h-11 w-full min-w-0 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          />
          <Button
            type="submit"
            size="icon"
            className="size-11 sm:size-9"
            aria-label={t("send")}
            disabled={busy || blocked || draft.trim() === ""}
          >
            <Send className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
          <span>{t("hint")}</span>
          <span id="chat-counter">
            <span className="sr-only">{t("counterLabel")}: </span>
            {draft.length}/{CHAT_MAX_MESSAGE_LENGTH}
          </span>
        </p>
        <LiveRegion message={counterNote} visible={truncated} className="text-xs text-foreground" />
        {remaining !== null && !showQuotaEnd && state.quota && (
          <p
            className={cn("text-xs", low ? "font-medium text-foreground" : "text-muted-foreground")}
          >
            {resets
              ? t("quotaLine", { remaining, limit: state.quota.limit, when: resets })
              : t("quotaLeft", { remaining, limit: state.quota.limit })}
            {low && ` · ${t("quotaLow")}`}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{t("safetyNote")}</p>
      </form>
    </div>
  );
}
