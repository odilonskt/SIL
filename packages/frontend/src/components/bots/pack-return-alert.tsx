"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";

const MESSAGE = { success: "packSuccess", pending: "packPending", cancel: "packFailure" } as const;

/** Volta do checkout do pacote (`/bots?pack=`). Não promete saldo: quem credita é o webhook. */
export function PackReturnAlert() {
  const t = useTranslations("Payments");
  const pack = useSearchParams().get("pack");
  if (pack !== "success" && pack !== "pending" && pack !== "cancel") {
    return null;
  }
  return (
    <Alert className="mx-auto mb-6 max-w-5xl" role="status">
      <AlertDescription>
        {t(MESSAGE[pack])}
        {pack === "cancel" && (
          <Link href="/help" className="ms-2 font-medium underline underline-offset-4">
            {t("support")}
          </Link>
        )}
      </AlertDescription>
    </Alert>
  );
}
