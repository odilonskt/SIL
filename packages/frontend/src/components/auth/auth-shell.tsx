"use client";

import type { ReactNode } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { BrandLogo } from "@/components/brand/brand-logo";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { SkipLink } from "@/components/layout/skip-link";

/**
 * Casca mínima de Login/2FA/Cadastro: skip link, landmark `main` e alternador
 * de tema no canto final. O layout interno fica nos formulários.
 */
export function AuthShell({
  children,
  hideBrand = false,
}: Readonly<{
  children: ReactNode;
  /** Esconde a marca do canto quando a tela já mostra a sua (Login). */
  hideBrand?: boolean;
}>) {
  const t = useTranslations("Nav");
  return (
    <div className="relative min-h-dvh">
      <SkipLink>{t("skipToContent")}</SkipLink>
      {!hideBrand && (
        <Link
          href="/"
          className="absolute start-4 top-4 z-10 rounded-md font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <BrandLogo label={t("brand")} />
        </Link>
      )}
      <div className="absolute end-4 top-4 z-10">
        <ThemeToggleButton />
      </div>
      <main id="conteudo-principal" tabIndex={-1} className="min-h-dvh focus:outline-none">
        {children}
      </main>
    </div>
  );
}
