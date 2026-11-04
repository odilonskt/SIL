"use client";

import { useEffect, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { formatPlanPrice, lowestPaidMonthly } from "@/components/pricing/pricing-matrix";
import type { Plan } from "@/components/settings/types";
import api from "@/lib/api";

/** "A partir de" do menor plano pago mensal, lido da API; falha ou sem plano pago = não renderiza nada. */
export function StartingPrice() {
  const t = useTranslations("Plans");
  const locale = useLocale();
  const [cents, setCents] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get<Plan[]>("/payments/plans")
      .then((res) => {
        const plan = Array.isArray(res.data) ? lowestPaidMonthly(res.data) : null;
        if (active && plan) {
          setCents(plan.priceInCents);
        }
      })
      .catch(() => {
        // Sem preço na landing é melhor que preço errado: /precos mostra o erro com "tentar de novo".
      });
    return () => {
      active = false;
    };
  }, []);

  if (cents === null) {
    return null;
  }
  return (
    <p className="mt-4 text-lg font-medium">
      {t("startingAt", { price: formatPlanPrice(locale, cents) })}
    </p>
  );
}
