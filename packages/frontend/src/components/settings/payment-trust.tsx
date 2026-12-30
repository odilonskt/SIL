"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/** Só fatos: quem processa, quem vê o cartão, a moeda e, para plano, como parar. */
export function PaymentTrust({
  plan = false,
  className,
}: Readonly<{ plan?: boolean; className?: string }>) {
  const t = useTranslations("Payments");
  return (
    <p className={cn("text-sm text-muted-foreground", className)}>
      {t("secure")} {plan && `${t("noAutoRenew")} `}
      <Link href="/help" className="underline underline-offset-4">
        {t("support")}
      </Link>
    </p>
  );
}
