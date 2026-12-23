"use client";

import { useEffect, useRef, useState } from "react";

import axios from "axios";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveRegion } from "@/components/ui/live-region";
import { RuleBlock } from "@/components/ui/rule-block";
import { composeSalesPost, type ComposeInput } from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { parseSchedule } from "./schedule-date";

const LINK_CLASS = "font-medium text-foreground underline underline-offset-4 hover:no-underline";

type Dialogs = "none" | "confirm" | "schedule";
type Attempt = { readonly mode: "publish" | "schedule"; readonly scheduledAt?: string };
type Problem = {
  readonly message: string;
  readonly plans: boolean;
  /** Só o 409 DUPLICATE_POST: o usuário pode confirmar e repetir a mesma tentativa. */
  readonly canConfirmDuplicate: boolean;
  /** Regra do produto barrou (plano, cadência, duplicidade), não uma falha. */
  readonly blocked?: boolean;
};

function newKey(): string {
  return globalThis.crypto.randomUUID();
}

function errorBody(error: unknown): { code?: string; nextAvailableAt?: string } {
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : undefined;
  return typeof data === "object" && data !== null ? data : {};
}

interface ComposePublishProps {
  readonly input: ComposeInput;
  readonly channelLabels: readonly string[];
  readonly onReset: () => void;
}

/** Publicar agora e agendar: reenvia o mesmo compose com `mode`. Preço, cota, cadência e duplicidade são do backend. */
export function ComposePublish({ input, channelLabels, onReset }: ComposePublishProps) {
  const t = useTranslations("Composer");
  const tState = useTranslations("ScreenStates");
  const format = useFormatter();
  const [dialog, setDialog] = useState<Dialogs>("none");
  const [scheduleRaw, setScheduleRaw] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [lastAttempt, setLastAttempt] = useState<Attempt | null>(null);
  // Mesma chave para a mesma tentativa (reenvio após queda de rede não duplica); outro corpo, outra chave.
  const keyRef = useRef<{ signature: string; key: string } | null>(null);
  // Os diálogos não têm gatilho Radix: sem isto o foco cai no <body> ao fechar (WCAG 2.4.3).
  const openerRef = useRef<HTMLElement | null>(null);
  const openDialog = (kind: Exclude<Dialogs, "none">): void => {
    openerRef.current = document.activeElement as HTMLElement | null;
    setDialog(kind);
  };
  useEffect(() => {
    if (dialog === "none" && openerRef.current) {
      const opener = openerRef.current;
      openerRef.current = null;
      setTimeout(() => opener.focus(), 0);
    }
  }, [dialog]);

  const keyFor = (attempt: Attempt): string => {
    const signature = `${attempt.mode}|${attempt.scheduledAt ?? ""}`;
    if (keyRef.current?.signature !== signature) {
      keyRef.current = { signature, key: newKey() };
    }
    return keyRef.current.key;
  };

  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "short", timeStyle: "short" });

  const describe = (error: unknown): Problem => {
    const status = getApiErrorStatus(error);
    const { code, nextAvailableAt } = errorBody(error);
    const plain = { plans: false, canConfirmDuplicate: false };
    if (status === 409 && code === "DUPLICATE_POST") {
      return {
        ...plain,
        message: t("publish.errors.duplicate"),
        canConfirmDuplicate: true,
        blocked: true,
      };
    }
    if (status === 429 && code === "CADENCE_TOO_SOON") {
      return {
        ...plain,
        blocked: true,
        message: nextAvailableAt
          ? t("publish.errors.cadenceAt", { time: when(nextAvailableAt) })
          : t("publish.errors.cadence"),
      };
    }
    if (status === 429) {
      return { ...plain, message: t("errors.rateLimited") };
    }
    if (status === 403) {
      return {
        ...plain,
        plans: true,
        blocked: true,
        message: getApiErrorMessage(error, t("publish.errors.generic")),
      };
    }
    if (status === 400) {
      return { ...plain, message: getApiErrorMessage(error, t("publish.errors.generic")) };
    }
    if (status === 422) {
      keyRef.current = null;
      return { ...plain, message: t("errors.unprocessable") };
    }
    if (status === undefined) {
      return { ...plain, message: t("errors.network") };
    }
    return { ...plain, message: t("publish.errors.generic") };
  };

  const submit = async (attempt: Attempt, confirmDuplicate = false) => {
    setLastAttempt(attempt);
    setBusy(true);
    setProblem(null);
    try {
      const body: ComposeInput = {
        ...input,
        mode: attempt.mode,
        ...(attempt.scheduledAt ? { scheduledAt: attempt.scheduledAt } : {}),
        ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
      };
      await composeSalesPost(body, keyFor(attempt));
      setDone(
        attempt.mode === "schedule" && attempt.scheduledAt
          ? t("publish.scheduled", { when: when(attempt.scheduledAt) })
          : t("publish.published", { count: channelLabels.length })
      );
      setDialog("none");
    } catch (error) {
      setProblem(describe(error));
      setDialog("none");
    } finally {
      setBusy(false);
    }
  };

  const confirmSchedule = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = parseSchedule(scheduleRaw);
    if (!parsed.ok) {
      setScheduleError(
        parsed.reason === "format"
          ? t("publish.errors.scheduleFormat")
          : t("publish.errors.scheduleRange")
      );
      return;
    }
    setScheduleError("");
    void submit({ mode: "schedule", scheduledAt: parsed.date.toISOString() });
  };

  const problemActions = problem && (problem.plans || problem.canConfirmDuplicate) && (
    <>
      {problem.plans && (
        <Link href="/precos" className={LINK_CLASS}>
          {t("errors.plans")}
        </Link>
      )}
      {problem.canConfirmDuplicate && lastAttempt && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void submit(lastAttempt, true)}
        >
          {t("publish.duplicateConfirm")}
        </Button>
      )}
    </>
  );

  if (done) {
    return (
      <div className="space-y-3">
        <LiveRegion
          visible
          className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground"
        >
          {done}
        </LiveRegion>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={onReset}>
            {t("result.another")}
          </Button>
          <Link href="/automations" className={LINK_CLASS}>
            {t("publish.seeHistory")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy} onClick={() => openDialog("confirm")}>
          {t("publish.now")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => openDialog("schedule")}
        >
          {t("publish.schedule")}
        </Button>
        <Button type="button" variant="ghost" onClick={onReset}>
          {t("result.another")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("publish.help")}</p>
      <LiveRegion>{busy ? t("publish.sending") : ""}</LiveRegion>

      {problem?.blocked && (
        <RuleBlock
          title={tState("publishBlockedTitle")}
          rule={problem.message}
          action={problemActions}
        />
      )}
      {problem && !problem.blocked && (
        <Alert variant="destructive">
          <AlertDescription>{problem.message}</AlertDescription>
        </Alert>
      )}

      <ConfirmDialog
        open={dialog === "confirm"}
        title={t("publish.confirmTitle", { count: channelLabels.length })}
        description={t("publish.confirmBody", { channels: channelLabels.join(", ") })}
        confirmLabel={busy ? t("publish.sending") : t("publish.confirm")}
        isPending={busy}
        onConfirm={() => void submit({ mode: "publish" })}
        onCancel={() => setDialog("none")}
      />

      <Dialog open={dialog === "schedule"} onOpenChange={(open) => !open && setDialog("none")}>
        <DialogContent>
          <form onSubmit={confirmSchedule} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {t("publish.scheduleTitle", { count: channelLabels.length })}
              </DialogTitle>
              <DialogDescription>{t("publish.scheduleHint")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="compose-schedule">{t("publish.scheduleLabel")}</Label>
              <Input
                id="compose-schedule"
                inputMode="numeric"
                autoComplete="off"
                placeholder={t("publish.schedulePlaceholder")}
                value={scheduleRaw}
                onChange={(event) => setScheduleRaw(event.target.value)}
                aria-invalid={scheduleError ? true : undefined}
                aria-describedby={scheduleError ? "compose-schedule-error" : undefined}
              />
              {scheduleError && (
                <p id="compose-schedule-error" role="alert" className="text-sm text-destructive">
                  {scheduleError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog("none")}>
                {t("lists.cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? t("publish.sending") : t("publish.scheduleConfirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
