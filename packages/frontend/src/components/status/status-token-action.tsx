"use client";

import { useRef, useState } from "react";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";

// Só age no clique: scanners de e-mail abrem o link e não podem confirmar/cancelar sozinhos.
export function StatusTokenAction({ action }: Readonly<{ action: "confirm" | "unsubscribe" }>) {
  const t = useTranslations(`Status.${action}`);
  const token = useSearchParams().get("token");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<"success" | "error" | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const run = async () => {
    setLoading(true);
    try {
      await api.post(`/status/${action}`, { token });
      setResult("success");
    } catch {
      setResult("error");
    } finally {
      setLoading(false);
      resultRef.current?.focus();
    }
  };

  return (
    <main
      id="conteudo-principal"
      tabIndex={-1}
      className="mx-auto max-w-md px-4 py-16 focus:outline-none sm:px-6"
    >
      <Card>
        <CardHeader>
          <CardTitle>{t("heading")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          {!token ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{t("missingToken")}</AlertDescription>
            </Alert>
          ) : (
            <>
              {result !== "success" && (
                <Button onClick={() => void run()} disabled={loading}>
                  {loading ? t("loading") : t("button")}
                </Button>
              )}
              <div ref={resultRef} tabIndex={-1} aria-live="polite" className="outline-none">
                {result === "success" && (
                  <Alert className="mt-3">
                    <AlertDescription>{t("success")}</AlertDescription>
                  </Alert>
                )}
                {result === "error" && (
                  <Alert variant="destructive" className="mt-3">
                    <AlertDescription>{t("error")}</AlertDescription>
                  </Alert>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
