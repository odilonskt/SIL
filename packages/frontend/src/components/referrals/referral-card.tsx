"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyReferral, type MyReferral } from "@/lib/api";

/** Meu código e link de indicação, com as contagens de cadastros e assinaturas. */
export function ReferralCard() {
  const t = useTranslations("Referrals");
  const [referral, setReferral] = useState<MyReferral | null>(null);
  const [hasError, setHasError] = useState(false);

  const load = useCallback(async () => {
    setHasError(false);
    try {
      setReferral(await getMyReferral());
    } catch {
      setHasError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  let content;
  if (hasError) {
    content = <LoadError message={t("loadError")} onRetry={() => void load()} />;
  } else if (!referral) {
    content = <Skeleton className="h-24 w-full" />;
  } else {
    content = (
      <div className="space-y-4">
        {(
          [
            ["code", referral.code, "copiedCode"],
            ["link", referral.link, "copiedLink"],
          ] as const
        ).map(([label, value, copied]) => (
          <div key={label} className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-sm text-muted-foreground">{t(label)}</span>
            <code className="break-all rounded-md bg-muted px-3 py-1.5 text-sm">{value}</code>
            <CopyButton
              value={value}
              label={t("copy")}
              copiedText={t(copied)}
              failedText={t("copyFailed")}
            />
          </div>
        ))}
        <dl className="flex gap-8 text-sm">
          <div>
            <dt className="text-muted-foreground">{t("signups")}</dt>
            <dd className="text-lg font-semibold">{referral.signups}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("conversions")}</dt>
            <dd className="text-lg font-semibold">{referral.conversions}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">{t("noCommission")}</p>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
