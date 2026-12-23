"use client";

import { useEffect, useRef, useState } from "react";

import { Radar } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useLoad } from "@/components/dashboard/use-load";
import { MonitorSkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { RuleBlock } from "@/components/ui/rule-block";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { monitorApi } from "./monitor-api";
import { MonitorCard } from "./monitor-card";
import { MonitorForm } from "./monitor-form";

async function loadOverview() {
  const [limits, monitors] = await Promise.all([monitorApi.limits(), monitorApi.list()]);
  return { limits, monitors };
}

export function MonitorPage() {
  const t = useTranslations("Monitor");
  const tStates = useTranslations("States");
  const { state, retry, reload } = useLoad(loadOverview);
  const [isCreating, setIsCreating] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const statusRef = useRef<HTMLParagraphElement>(null);
  const focusStatus = useRef(false);
  const focusNew = useRef(false);

  // Só depois dos dados novos: o cartão excluído (ou o formulário) já saiu e o foco não se perde com ele.
  useEffect(() => {
    if (focusStatus.current) {
      focusStatus.current = false;
      statusRef.current?.focus();
    }
  }, [state]);

  const changed = (message: string, moveFocus: boolean) => {
    setAnnouncement(message);
    focusStatus.current = moveFocus;
    reload();
  };

  if (state.status === "loading") {
    return <MonitorSkeleton label={tStates("loading")} />;
  }
  if (state.status === "error") {
    // 403 nas leituras é o bloqueio de plano (PlanFeatureGuard), não uma falha para tentar de novo.
    return getApiErrorStatus(state.error) === 403 ? (
      <PlanBlock />
    ) : (
      <LoadError
        message={getApiErrorMessage(state.error, t("loadError"))}
        onRetry={retry}
        retryLabel={tStates("retry")}
      />
    );
  }

  const { limits, monitors } = state.data;
  const { maxMonitors, monitorsUsed } = limits.plan;
  if (maxMonitors <= 0 && monitors.length === 0) {
    return <PlanBlock />;
  }
  const canCreate = monitorsUsed < maxMonitors && !limits.lockedOut;
  const newButton = canCreate && !isCreating && (
    <Button
      ref={(button) => {
        // Ao cancelar o formulário, o foco volta para quem o abriu.
        if (button && focusNew.current) {
          focusNew.current = false;
          button.focus();
        }
      }}
      type="button"
      onClick={() => setIsCreating(true)}
    >
      {t("new")}
    </Button>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        description={
          <>
            {t("intro")}
            <span className="mt-1 block">
              {t("usage", { used: monitorsUsed, max: maxMonitors })}
            </span>
          </>
        }
        action={monitors.length > 0 ? newButton : undefined}
      />

      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={announcement ? "text-sm font-medium" : "sr-only"}
      >
        {announcement}
      </p>

      {limits.lockedOut && (
        <Alert variant="warning">
          <AlertDescription>{t("lockedOut")}</AlertDescription>
        </Alert>
      )}

      {/* O risco fica à vista antes de qualquer criação; o aceite é no último passo do formulário. */}
      {!isCreating && (
        <Alert variant="warning" role="note">
          <AlertDescription>
            <p>{t("form.risk.ban")}</p>
            <p>{t("form.risk.lgpd")}</p>
          </AlertDescription>
        </Alert>
      )}

      {isCreating && (
        <MonitorForm
          limits={limits}
          onCancel={() => {
            focusNew.current = true;
            setIsCreating(false);
          }}
          onCreated={() => {
            setIsCreating(false);
            changed(t("done.created"), true);
          }}
        />
      )}

      {monitors.length === 0 && !isCreating && (
        <EmptyState
          icon={Radar}
          title={t("empty")}
          description={t(canCreate ? "emptyHint" : "emptyBlocked")}
          action={newButton || undefined}
        />
      )}
      <div className="stagger-in space-y-4">
        {monitors.map((monitor) => (
          <MonitorCard
            key={monitor.id}
            monitor={monitor}
            onChanged={(done) => changed(t(`done.${done}`), done === "deleted")}
          />
        ))}
      </div>
    </div>
  );
}

/** Bloqueio do produto: o que foi barrado, a regra e o que fazer. */
function PlanBlock() {
  const t = useTranslations("Monitor");
  return (
    <RuleBlock
      role="status"
      title={t("plan.title")}
      rule={t("plan.rule")}
      action={
        <Link href="/settings/billing" className={buttonVariants()}>
          {t("plan.action")}
        </Link>
      }
    />
  );
}
