"use client";

import { ReactNode, useEffect, useState } from "react";

import { ArrowRight, CircleAlert, Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";

type Status = "verifying" | "success" | "invalid";

/**
 * Abre pelo link do e-mail (#76). O POST acontece ao abrir a página (um GET com efeito colateral seria disparado por
 * pré-visualizadores de link) e nunca abre sessão: depois da confirmação o usuário entra pelo login.
 */
export function VerifyEmail({ token }: Readonly<{ token: string }>) {
  const t = useTranslations("Auth");
  const [status, setStatus] = useState<Status>(token ? "verifying" : "invalid");

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    api
      .post("/auth/verify-email", { token })
      .then(() => {
        if (!cancelled) {
          setStatus("success");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("invalid");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const icons: Record<Status, ReactNode> = {
    verifying: <Loader2 className="h-8 w-8 animate-spin text-primary-foreground" />,
    success: <MailCheck className="h-8 w-8 text-primary-foreground" />,
    invalid: <CircleAlert className="h-8 w-8 text-primary-foreground" />,
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="absolute right-4 top-4">
        <ThemeToggleButton />
      </div>
      <Card className="w-full max-w-md overflow-hidden border shadow-sm">
        <CardHeader className="space-y-1 pb-6 pt-10 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
            {icons[status]}
          </div>
          <CardTitle as="h1" className="text-3xl font-semibold tracking-tight">
            {t("verifyEmail.title")}
          </CardTitle>
          <CardDescription role="status">{t(`verifyEmail.${status}`)}</CardDescription>
        </CardHeader>
        <CardContent className="pb-10 text-center">
          {status !== "verifying" && (
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline"
            >
              {t("verifyEmail.goLogin")}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
