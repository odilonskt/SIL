"use client";

import { useCallback, useEffect, useState } from "react";

import { Ticket } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  MARKETPLACE_LABEL,
  SUPPORTED_MARKETPLACES,
  type Marketplace,
} from "@/components/affiliate-links/types";
import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { RuleBlock } from "@/components/ui/rule-block";
import { Skeleton } from "@/components/ui/skeleton";
import { listCoupons, type Coupon } from "@/lib/api";
import { getApiErrorStatus } from "@/lib/errors";

import { CouponCard } from "./coupon-card";
import { CouponClicksCard } from "./coupon-clicks-card";

export function CouponsPage() {
  const t = useTranslations("Coupons");
  const tState = useTranslations("ScreenStates");
  const { user, isLoading: isAuthLoading } = useAuth();
  const [marketplace, setMarketplace] = useState<Marketplace | "">("");
  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [isForbidden, setIsForbidden] = useState(false);
  const [hasError, setHasError] = useState(false);

  const load = useCallback(async () => {
    setCoupons(null);
    setHasError(false);
    try {
      // O backend já devolve só os ativos e válidos, filtrados por marketplace.
      const items = await listCoupons(marketplace ? { marketplace } : {});
      setCoupons(items);
      setCodes((prev) => ({
        ...prev,
        ...Object.fromEntries(items.map((c) => [c.id, c.code ?? c.title])),
      }));
    } catch (err) {
      setCoupons([]);
      if (getApiErrorStatus(err) === 403) {
        setIsForbidden(true);
      } else {
        setHasError(true);
      }
    }
  }, [marketplace]);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  if (isAuthLoading) {
    return <Skeleton className="h-64 rounded-lg" />;
  }
  if (!user) {
    return <SessionRequired message={t("sessionRequired")} />;
  }

  let list;
  if (hasError) {
    list = (
      <LoadError
        message={t("errorLoad")}
        onRetry={() => void load()}
        retryLabel={tState("retry")}
      />
    );
  } else if (coupons === null) {
    list = (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full rounded-lg" />
        ))}
      </div>
    );
  } else if (coupons.length === 0) {
    list = (
      <EmptyState icon={Ticket} title={tState("couponsTitle")} description={t("empty")} as="h2" />
    );
  } else {
    list = (
      <ul className="stagger-in grid gap-4 lg:grid-cols-2">
        {coupons.map((coupon) => (
          <li key={coupon.id}>
            <CouponCard coupon={coupon} onPlanBlocked={() => setIsForbidden(true)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader description={t("subtitle")} />
        <p className="text-xs text-muted-foreground">{t("limitNote")}</p>
      </div>

      {isForbidden && (
        <RuleBlock
          title={tState("couponsBlockedTitle")}
          rule={t("forbiddenPlan")}
          action={
            <Link href="/settings/billing" className="underline">
              {t("upgradePlan")}
            </Link>
          }
        />
      )}

      {!isForbidden && (
        <>
          <div className="flex items-center gap-2">
            <label htmlFor="coupon-marketplace" className="text-sm font-medium">
              {t("filterLabel")}
            </label>
            <select
              id="coupon-marketplace"
              value={marketplace}
              onChange={(e) => setMarketplace(e.target.value as Marketplace | "")}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
            >
              <option value="">{t("filterAll")}</option>
              {SUPPORTED_MARKETPLACES.map((mp) => (
                <option key={mp} value={mp}>
                  {MARKETPLACE_LABEL[mp]}
                </option>
              ))}
            </select>
          </div>

          {list}
        </>
      )}

      <CouponClicksCard codes={codes} />
    </div>
  );
}
