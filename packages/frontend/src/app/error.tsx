"use client";

import { useEffect } from "react";

import { useTranslations } from "next-intl";

import { BoundaryScreen } from "@/components/layout/boundary-screen";
import { Button } from "@/components/ui/button";

export default function RouteError({
  error,
  retry,
  reset,
}: {
  readonly error: Error & { digest?: string };
  // `retry` refaz a busca no servidor (Next 16.3.5); `reset` só limpa o erro e fica de reserva (#244).
  readonly retry?: () => void;
  readonly reset?: () => void;
}) {
  const t = useTranslations("RouteError");

  // Só no console do navegador: nada é enviado a serviço externo (consentimento, #228).
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <BoundaryScreen
      role="alert"
      title={t("title")}
      description={t("description")}
      homeLabel={t("home")}
      dashboardLabel={t("dashboard")}
    >
      <Button type="button" onClick={retry ?? reset}>
        {t("retry")}
      </Button>
    </BoundaryScreen>
  );
}
