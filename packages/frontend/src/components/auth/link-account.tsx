"use client";

import { ReactNode, useEffect, useState } from "react";

import { ArrowRight, CircleAlert, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";

type Status = "verifying" | "invalid";

interface ConfirmLinkResponse {
  requires2FA?: boolean;
}

/**
 * Abre pelo link do e-mail de vínculo do Google. O POST acontece ao abrir a página (um GET com efeito colateral seria
 * disparado por pré-visualizadores de link). Sucesso abre a sessão por cookie httpOnly; com 2FA o token pendente
 * também fica em cookie e o passo do código é o do login. O token é de uso único e sai da barra de endereço.
 */
export function LinkAccount({ token }: Readonly<{ token: string }>) {
  const t = useTranslations("Auth");
  const router = useRouter();
  const [status, setStatus] = useState<Status>(token ? "verifying" : "invalid");

  useEffect(() => {
    if (!token) {
      return;
    }
    // Tira o token do histórico e da barra de endereço antes de qualquer coisa.
    window.history.replaceState(null, "", window.location.pathname);
    let cancelled = false;
    api
      .post<ConfirmLinkResponse>("/auth/oauth/confirm-link", { token })
      .then((response) => {
        if (cancelled) {
          return;
        }
        router.replace(response.data?.requires2FA ? "/login?requires2fa=1" : "/dashboard");
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("invalid");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  const icons: Record<Status, ReactNode> = {
    verifying: <Loader2 className="h-8 w-8 animate-spin text-primary-foreground" />,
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
            {t("linkAccount.title")}
          </CardTitle>
          <CardDescription role="status">{t(`linkAccount.${status}`)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pb-10 text-center">
          {status === "verifying" && (
            <p className="text-sm text-muted-foreground">{t("linkAccount.passwordRemoved")}</p>
          )}
          {status === "invalid" && (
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
