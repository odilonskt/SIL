"use client";

import { useState } from "react";

import Link from "next/link";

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
}

/** Passo 1: o recurso é não oficial. Sem este aceite o backend recusa conectar e publicar. */
export function ZapiConsentCard({ consent, onAccepted }: Readonly<ZapiConsentCardProps>) {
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
      setError(getApiErrorMessage(err, "Não foi possível registrar o aceite"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          1. Termo de risco
          {consent.accepted && <Badge variant="secondary">Aceito</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          A publicação em grupos de WhatsApp usa conexão por QR Code (Baileys), que{" "}
          <strong>não é a API oficial do WhatsApp</strong>. O WhatsApp pode restringir ou banir o
          número, mesmo seguindo todas as boas práticas. Use um número dedicado à divulgação e leia
          a seção 13 dos{" "}
          <Link href="/terms" className="underline">
            Termos de Uso
          </Link>
          .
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
                aria-label="Li e aceito os riscos"
              />
              <span>
                Li e aceito os riscos de conectar o WhatsApp por QR Code, inclusive o de banimento
                do número.
              </span>
            </label>
            <Button type="button" disabled={!checked || isSaving} onClick={() => void accept()}>
              Aceitar e continuar
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
