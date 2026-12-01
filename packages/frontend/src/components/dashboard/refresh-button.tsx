"use client";

import { useState } from "react";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useAnalytics } from "@/hooks/useAnalytics";

/** Recarrega as métricas sob demanda; fica desabilitado e gira enquanto busca (sem animação com movimento reduzido). */
export function RefreshButton() {
  const t = useTranslations("DashboardHome");
  const { refetch } = useAnalytics();
  const [busy, setBusy] = useState(false);

  const onClick = async () => {
    setBusy(true);
    try {
      await refetch();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => void onClick()}
      disabled={busy}
      aria-busy={busy}
      className="w-full sm:w-auto"
    >
      <RefreshCw
        className={busy ? "animate-spin motion-reduce:animate-none" : ""}
        aria-hidden="true"
      />
      {t("refresh")}
    </Button>
  );
}
