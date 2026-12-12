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
    verifying: (
      <Loader2
        aria-hidden="true"
        className="h-8 w-8 animate-spin text-primary-foreground motion-reduce:animate-none"
      />
    ),
    invalid: <CircleAlert aria-hidden="true" className="h-8 w-8 text-primary-foreground" />,
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-background px-4 pb-8 pt-20 sm:p-6">
      <div className="absolute end-4 top-4">
        <ThemeToggleButton />
      </div>
      <Card
        aria-busy={status === "verifying"}
        className="w-full max-w-md overflow-hidden border shadow-sm"
      >
        <CardHeader className="space-y-2 px-4 pb-6 pt-8 text-center sm:px-8 sm:pt-10">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
            {icons[status]}
          </div>
          <CardTitle
            as="h1"
            className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            {t("linkAccount.title")}
          </CardTitle>
          <CardDescription role="status">{t(`linkAccount.${status}`)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 px-4 pb-8 text-center sm:px-8 sm:pb-10">
          {status === "verifying" && (
            <p className="text-balance text-sm leading-relaxed text-muted-foreground">
              {t("linkAccount.passwordRemoved")}
            </p>
          )}
          {status === "invalid" && (
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {t("verifyEmail.goLogin")}
              <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
            </Link>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
