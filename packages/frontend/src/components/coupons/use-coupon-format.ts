import { useLocale, useTranslations } from "next-intl";

import type { Coupon } from "@/lib/api";

/** Formatadores de cupom no idioma atual (desconto, data de validade, valor mínimo). */
export function useCouponFormat() {
  const locale = useLocale();
  const t = useTranslations("Coupons.discount");
  const money = (value: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" }).format(value);

  return {
    money,
    date: (iso: string) => new Date(iso).toLocaleDateString(locale),
    discount: (c: Pick<Coupon, "kind" | "value">) => {
      // Oferta importada: o provedor não informa o desconto como número.
      if (c.kind === "OTHER") {
        return null;
      }
      if (c.kind === "FREE_SHIPPING") {
        return t("freeShipping");
      }
      return c.kind === "PERCENT"
        ? t("percent", { value: c.value ?? 0 })
        : t("fixed", { value: money(c.value ?? 0) });
    },
  };
}
