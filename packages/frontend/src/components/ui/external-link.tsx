"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

/** Link para fora do site: nova aba segura e aviso só para leitor de tela. Use só com https de documentação oficial. */
export function ExternalLink({ href, children }: Readonly<{ href: string; children: ReactNode }>) {
  const t = useTranslations("Credentials");
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-foreground underline underline-offset-4 hover:no-underline"
    >
      {children}
      <span className="sr-only"> {t("opensNewTab")}</span>
    </a>
  );
}
