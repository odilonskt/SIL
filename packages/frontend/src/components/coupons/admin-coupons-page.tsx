"use client";

import { useCallback, useEffect, useState } from "react";

import { Plus, Ticket } from "lucide-react";
import { useTranslations } from "next-intl";

import { MARKETPLACE_LABEL } from "@/components/affiliate-links/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import {
  deleteAdminCoupon,
  listAdminCoupons,
  updateAdminCoupon,
  type AdminCoupon,
} from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { CouponFormDialog } from "./coupon-form-dialog";
import { useCouponFormat } from "./use-coupon-format";

/** Gestão de cupons (a rota fica sob o layout de /admin; o backend exige ADMIN em cada chamada). */
export function AdminCouponsPage() {
  const t = useTranslations("Coupons.admin");
  const fmt = useCouponFormat();
  const tState = useTranslations("ScreenStates");
  const [coupons, setCoupons] = useState<AdminCoupon[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCoupon | null>(null);
  const [removing, setRemoving] = useState<AdminCoupon | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      setCoupons(await listAdminCoupons());
    } catch (err) {
      setCoupons([]);
      setLoadError(
        getApiErrorStatus(err) === 403 ? t("forbidden") : getApiErrorMessage(err, t("loadError"))
      );
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (coupon: AdminCoupon) => {
    setIsRemoving(true);
    setActionError("");
    try {
      await deleteAdminCoupon(coupon.id);
      await load();
    } catch (err) {
      setActionError(getApiErrorMessage(err, t("deleteError")));
    } finally {
      setIsRemoving(false);
      setRemoving(null);
    }
  };

  const toggle = async (coupon: AdminCoupon) => {
    setActionError("");
    try {
      await updateAdminCoupon(coupon.id, {
        status: coupon.status === "ACTIVE" ? "PAUSED" : "ACTIVE",
      });
      await load();
    } catch (err) {
      setActionError(getApiErrorMessage(err, t("statusError")));
    }
  };

  const openForm = (coupon: AdminCoupon | null) => {
    setEditing(coupon);
    setIsFormOpen(true);
  };

  let body;
  if (loadError) {
    body = (
      <LoadError message={loadError} onRetry={() => void load()} retryLabel={tState("retry")} />
    );
  } else if (coupons === null) {
    body = <Skeleton className="h-32 w-full" />;
  } else if (coupons.length === 0) {
    body = (
      <EmptyState
        icon={Ticket}
        title={tState("adminCouponsTitle")}
        description={t("empty")}
        as="h3"
        className="border-0"
      />
    );
  } else {
    body = (
      <ul className="divide-y divide-border rounded-md border">
        {coupons.map((coupon) => (
          <li
            key={coupon.id}
            className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{coupon.code ?? coupon.title}</span>
                <Badge variant="outline">{MARKETPLACE_LABEL[coupon.marketplace]}</Badge>
                <Badge variant={coupon.status === "ACTIVE" ? "default" : "secondary"}>
                  {t(`status.${coupon.status}`)}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {[
                  // Sem código o título já é o nome da linha.
                  coupon.code && coupon.title,
                  fmt.discount(coupon),
                  t("until", { date: fmt.date(coupon.expiresAt) }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {coupon.providerId ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void toggle(coupon)}
                  aria-label={t(coupon.status === "ACTIVE" ? "pauseNamed" : "resumeNamed", {
                    title: coupon.title,
                  })}
                >
                  {t(coupon.status === "ACTIVE" ? "pause" : "resume")}
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openForm(coupon)}
                    aria-label={t("editNamed", { code: coupon.code ?? "" })}
                  >
                    {t("edit")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setRemoving(coupon)}
                    aria-label={t("deleteNamed", { code: coupon.code ?? "" })}
                  >
                    {t("delete")}
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <Button size="sm" onClick={() => openForm(null)}>
          <Plus className="me-2 h-4 w-4" aria-hidden="true" />
          {t("new")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {actionError && (
          <Alert variant="destructive">
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        )}
        {body}
      </CardContent>
      <CouponFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        coupon={editing}
        onSaved={() => void load()}
      />
      <ConfirmDialog
        open={removing !== null}
        title={t("delete")}
        description={removing ? t("deleteConfirm", { code: removing.code ?? "" }) : ""}
        confirmLabel={t("delete")}
        destructive
        isPending={isRemoving}
        onConfirm={() => {
          if (removing) {
            void remove(removing);
          }
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}
