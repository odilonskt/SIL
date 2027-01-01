"use client";

import { useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { MARKETPLACE_LABEL } from "@/components/affiliate-links/types";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { LiveRegion } from "@/components/ui/live-region";
import { shareCoupon, type Coupon, type SharedCouponLink } from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";
import { cn } from "@/lib/utils";

import { useCouponFormat } from "./use-coupon-format";

interface CouponCardProps {
  readonly coupon: Coupon;
  /** Chamado quando o plano não permite gerar link (403). */
  readonly onPlanBlocked: () => void;
}

export function CouponCard({ coupon, onPlanBlocked }: CouponCardProps) {
  const t = useTranslations("Coupons");
  const fmt = useCouponFormat();
  const discount = fmt.discount(coupon);
  const [link, setLink] = useState<SharedCouponLink | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [error, setError] = useState("");

  const share = async () => {
    setIsSharing(true);
    setError("");
    try {
      setLink(await shareCoupon(coupon.id));
    } catch (err) {
      if (getApiErrorStatus(err) === 403) {
        onPlanBlocked();
      }
      setError(getApiErrorMessage(err, t("card.shareError")));
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{MARKETPLACE_LABEL[coupon.marketplace]}</Badge>
          <span className="font-medium">{coupon.title}</span>
        </div>
        {discount && <p className="text-sm text-muted-foreground">{discount}</p>}

        {coupon.code && (
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-md bg-muted px-3 py-1.5 text-sm font-medium">
              {coupon.code}
            </code>
            <CopyButton
              value={coupon.code}
              label={t("card.copy")}
              copiedText={t("card.copied", { code: coupon.code })}
              failedText={t("card.copyFailed")}
            />
          </div>
        )}

        <ul className="space-y-1 text-sm text-muted-foreground">
          <li>{t("card.validUntil", { date: fmt.date(coupon.expiresAt) })}</li>
          {coupon.minOrderValue ? (
            <li>{t("card.minOrder", { value: fmt.money(coupon.minOrderValue) })}</li>
          ) : null}
          {coupon.terms ? <li>{t("card.terms", { terms: coupon.terms })}</li> : null}
        </ul>

        <p className="text-xs text-muted-foreground">{t("affiliateNotice")}</p>

        {link && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{t("card.myLink")}</span>
            <code className="break-all rounded-md bg-muted px-3 py-1.5 text-sm">
              {link.shortUrl}
            </code>
            <CopyButton
              value={link.shortUrl}
              label={t("card.copy")}
              copiedText={t("card.linkCopied")}
              failedText={t("card.copyFailed")}
            />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => void share()} disabled={isSharing}>
            {isSharing ? t("card.sharing") : t("card.share")}
          </Button>
          {coupon.code && (
            <Link
              href="/automations?preset=cupom"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              {t("card.createPost")}
            </Link>
          )}
        </div>
        <LiveRegion message={link ? t("card.linkReady") : ""} />
      </CardContent>
    </Card>
  );
}
