"use client";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { openConsentPreferences } from "@/lib/consent";
import { hasAnalytics } from "@/lib/ga";
import { hasAds } from "@/lib/pixels";

/** Retirar o consentimento sem precisar de conta (LGPD): reabre o aviso de cookies. */
export function CookiePreferencesButton() {
  const t = useTranslations("AccountMenu");
  if (!hasAnalytics() && !hasAds()) {
    return null;
  }
  return (
    <Button type="button" variant="outline" className="mt-4" onClick={openConsentPreferences}>
      {t("privacy")}
    </Button>
  );
}
