"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { BrandLogo } from "@/components/brand/brand-logo";
import { STATUS_ACTION_CLASS, StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

// Recebe só `retry`: o erro não é lido nem exibido, para não vazar detalhes internos.
export default function ErrorPage({ retry }: Readonly<{ retry: () => void }>) {
  const t = useTranslations("States");
  const nav = useTranslations("Nav");

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-gutter">
      <BrandLogo label={nav("brand")} />
      <StatusScreen
        alert
        icon={TriangleAlert}
        label={t("status.label", { code: "500" })}
        title={t("errorTitle")}
        text={t("errorDescription")}
        action={
          <Button className={STATUS_ACTION_CLASS} onClick={() => retry()}>
            {t("retry")}
          </Button>
        }
        links={[
          { href: "/", label: t("status.homeShort") },
          { href: "/support", label: t("status.help") },
        ]}
      />
    </main>
  );
}
