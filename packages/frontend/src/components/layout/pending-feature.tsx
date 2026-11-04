import Link from "next/link";
import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";

/** Estado vazio honesto para funções cujo backend ainda não existe: sem dados simulados, fora do menu. */
export function PendingFeature({ feature }: Readonly<{ feature: string }>) {
  const t = useTranslations("Pending");

  return (
    <section aria-labelledby="pending-heading" className="mx-auto max-w-xl py-8 text-center">
      <h2 id="pending-heading" className="text-xl font-semibold tracking-tight">
        {t(`${feature}.title`)}
      </h2>
      <p className="mt-2 text-muted-foreground">{t(`${feature}.description`)}</p>
      <p role="status" className="mt-6 font-medium">
        {t("status")}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{t("note")}</p>
      <Link href="/dashboard" className={buttonVariants({ variant: "outline", className: "mt-6" })}>
        {t("back")}
      </Link>
    </section>
  );
}
