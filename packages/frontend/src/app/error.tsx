"use client";

import { useTranslations } from "next-intl";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";

// Recebe só `retry`: o erro não é lido nem exibido, para não vazar detalhes internos.
export default function ErrorPage({ retry }: Readonly<{ retry: () => void }>) {
  const t = useTranslations("States");
  const nav = useTranslations("Nav");

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-gutter text-center">
      <BrandLogo label={nav("brand")} />
      <div role="alert" className="flex flex-col items-center gap-4">
        <h1 className="text-balance text-3xl font-semibold tracking-tight">{t("errorTitle")}</h1>
        <p className="text-muted-foreground">{t("errorDescription")}</p>
      </div>
      <Button onClick={() => retry()}>{t("retry")}</Button>
    </main>
  );
}
