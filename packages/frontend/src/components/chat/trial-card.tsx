"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import type { ChatAccess } from "@/lib/chat/contract";

const BOT_LINKS = [
  { key: "telegram", href: "/bots/telegram" },
  { key: "whatsapp", href: "/bots/whatsapp" },
  { key: "discord", href: "/bots/discord" },
] as const;

/** Teste único usado: convite sem pressão e, se a pessoa quiser, o caminho para conectar os bots. */
export function TrialCard({
  upgrade,
  dismissed,
  onDismiss,
}: Readonly<{ upgrade: ChatAccess["upgrade"]; dismissed: boolean; onDismiss: () => void }>) {
  const t = useTranslations("Chat");
  if (dismissed) {
    return <p className="text-xs text-muted-foreground">{t("trialDismissed")}</p>;
  }
  return (
    <section
      aria-label={t("trialTitle")}
      className="space-y-3 rounded-lg border border-border bg-card p-3 text-sm"
    >
      <p className="font-medium text-foreground">{t("trialTitle")}</p>
      <p className="text-muted-foreground">{t("trialBody", { plan: upgrade.planName })}</p>
      <div className="flex flex-wrap gap-2">
        <Link href={upgrade.href} className={buttonVariants({ size: "sm" })}>
          {t("viewPlans")}
        </Link>
        <Button size="sm" variant="outline" onClick={onDismiss}>
          {t("notNow")}
        </Button>
      </div>
      <div className="space-y-1 border-t border-border pt-3">
        <p className="text-xs font-medium text-foreground">{t("botsStepsTitle")}</p>
        <ol className="list-decimal space-y-1 ps-5 text-xs text-muted-foreground">
          <li>{t("botsStep1")}</li>
          <li>
            {t("botsStep2")}{" "}
            {BOT_LINKS.map((b, i) => (
              <span key={b.key}>
                {i > 0 && " · "}
                <Link href={b.href} className="text-foreground underline underline-offset-2">
                  {t(`botName.${b.key}`)}
                </Link>
              </span>
            ))}
          </li>
          <li>{t("botsStep3")}</li>
        </ol>
      </div>
    </section>
  );
}
