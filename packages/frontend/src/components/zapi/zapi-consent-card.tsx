"use client";

import { useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { zapiApi } from "./zapi-api";
import type { ZapiConsent } from "./zapi-types";

interface ZapiConsentCardProps {
  consent: ZapiConsent;
  onAccepted: (consent: ZapiConsent) => void;
  /** Mostra "1." no título, na tela em que o termo é o primeiro passo. */
  numbered?: boolean;
}

/** Passo 1: o recurso é não oficial. Sem este aceite o backend recusa conectar e publicar. */
export function ZapiConsentCard({
  consent,
  onAccepted,
  numbered = true,
}: Readonly<ZapiConsentCardProps>) {
  const t = useTranslations("Zapi.consent");
  const [checked, setChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  const accept = async () => {
    setIsSaving(true);
    setError("");
    try {
      onAccepted(await zapiApi.acceptConsent());
    } catch (err) {
      setError(getApiErrorMessage(err, t("error")));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {numbered ? `1. ${t("title")}` : t("title")}
          {consent.accepted && <Badge variant="secondary">{t("accepted")}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {t.rich("body", {
            strong: (chunks) => <strong>{chunks}</strong>,
            terms: (chunks) => (
              <Link href="/terms" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
        {error && (
          <Alert ref={errorRef} tabIndex={-1} variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {!consent.accepted && (
          <>
            <label className="flex items-start gap-2">
              <Checkbox
                checked={checked}
                onCheckedChange={(value) => setChecked(value === true)}
                aria-label={t("acceptLabel")}
              />
              <span>{t("accept")}</span>
            </label>
            <Button type="button" disabled={!checked || isSaving} onClick={() => void accept()}>
              {t("submit")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
