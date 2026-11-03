"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCouponClicks, type CouponClicks } from "@/lib/api";

interface CouponClicksCardProps {
  /** id do cupom -> código, para os cupons já carregados na página. */
  readonly codes: Record<string, string>;
}

/** Cliques por cupom nos links do próprio usuário (uso real na loja não é observável). */
export function CouponClicksCard({ codes }: CouponClicksCardProps) {
  const t = useTranslations("Coupons.clicks");
  const [rows, setRows] = useState<CouponClicks[] | null>(null);
  const [hasError, setHasError] = useState(false);

  const load = useCallback(async () => {
    setHasError(false);
    try {
      setRows(await getCouponClicks());
    } catch {
      setHasError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  let content;
  if (hasError) {
    content = <LoadError message={t("error")} onRetry={() => void load()} />;
  } else if (rows === null) {
    content = <Skeleton className="h-16 w-full" />;
  } else if (rows.length === 0) {
    content = <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  } else {
    content = (
      <ul className="divide-y divide-border rounded-md border">
        {rows.map((row) => (
          <li key={row.couponId} className="flex items-center justify-between px-3 py-2 text-sm">
            <span className="font-medium">{codes[row.couponId] ?? t("unknown")}</span>
            <span className="text-muted-foreground">{t("count", { count: row.clickCount })}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
