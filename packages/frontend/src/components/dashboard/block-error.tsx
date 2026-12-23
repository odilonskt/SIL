"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { LoadError } from "@/components/ui/load-error";
import { getApiErrorStatus } from "@/lib/errors";

/** Falha de um bloco: 403 é limite do plano (aviso calmo, com saída); o resto pede nova tentativa. */
export function BlockError({
  error,
  message,
  onRetry,
}: {
  readonly error: unknown;
  readonly message: string;
  readonly onRetry: () => void;
}) {
  const t = useTranslations("Overview");
  const tPlan = useTranslations("Dashboard");
  const tHome = useTranslations("DashboardHome");
  if (getApiErrorStatus(error) === 403) {
    return (
      <p className="text-sm text-muted-foreground">
        {tPlan("planUnavailable")}{" "}
        <Link href="/settings/billing" className="underline underline-offset-4">
          {tHome("quickPlans")}
        </Link>
      </p>
    );
  }
  return <LoadError message={message} onRetry={onRetry} retryLabel={t("retry")} />;
}
