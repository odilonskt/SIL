"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { SkipLink } from "@/components/layout/skip-link";

/**
 * Casca mínima de Login/2FA/Cadastro: skip link, landmark `main` e alternador
 * de tema no canto final. O layout interno fica nos formulários.
 */
export function AuthShell({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("Nav");
  return (
    <div className="relative min-h-dvh">
      <SkipLink>{t("skipToContent")}</SkipLink>
      <div className="absolute end-4 top-4 z-10">
        <ThemeToggleButton />
      </div>
      <main id="conteudo-principal" tabIndex={-1} className="min-h-dvh focus:outline-none">
        {children}
      </main>
    </div>
  );
}
