"use client";

import { cloneElement, useEffect, useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import * as z from "zod";

import {
  MARKETPLACE_LABEL,
  SUPPORTED_MARKETPLACES,
  type Marketplace,
} from "@/components/affiliate-links/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createAdminCoupon,
  updateAdminCoupon,
  type AdminCoupon,
  type AdminCouponInput,
  type CouponKind,
  type CouponStatus,
} from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

const KINDS: Exclude<CouponKind, "OTHER">[] = ["PERCENT", "FIXED", "FREE_SHIPPING"];
const STATUSES: CouponStatus[] = ["ACTIVE", "PAUSED"];
const FIELD_CLASS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11";

type ManualKind = Exclude<CouponKind, "OTHER">;

interface FormValues {
  marketplace: string;
  code: string;
  title: string;
  kind: ManualKind;
  value: string;
  minOrderValue: string;
  terms: string;
  targetUrl: string;
  startsAt: string;
  expiresAt: string;
  status: CouponStatus;
}

/** ISO -> valor de <input type="datetime-local"> no fuso local. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const EMPTY: FormValues = {
  marketplace: "",
  code: "",
  title: "",
  kind: "PERCENT",
  value: "",
  minOrderValue: "",
  terms: "",
  targetUrl: "",
  startsAt: "",
  expiresAt: "",
  status: "ACTIVE",
};

/** Validação só por UX: o servidor decide (allow-list de targetUrl, validade etc.). */
function buildSchema(t: (key: string) => string) {
  return z
    .object({
      marketplace: z.string().min(1, t("errors.required")),
      code: z.string().trim().min(1, t("errors.required")).max(64),
      title: z.string().trim().min(1, t("errors.required")).max(120),
      kind: z.enum(["PERCENT", "FIXED", "FREE_SHIPPING"]),
      value: z.string(),
      minOrderValue: z.string(),
      terms: z.string().max(500),
      targetUrl: z
        .string()
        .trim()
        .min(1, t("errors.required"))
        .refine((v) => /^https:\/\/\S+$/i.test(v), t("errors.urlHttps")),
      startsAt: z.string().min(1, t("errors.required")),
      expiresAt: z.string().min(1, t("errors.required")),
      status: z.enum(["ACTIVE", "PAUSED"]),
    })
    .superRefine((v, ctx) => {
      const value = v.value.trim() === "" ? null : Number(v.value);
      const fail = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      if (v.kind === "PERCENT" && (value === null || value < 1 || value > 100)) {
        fail("value", t("errors.percentRange"));
      } else if (v.kind === "FIXED" && (value === null || value <= 0)) {
        fail("value", t("errors.fixedPositive"));
      } else if (v.kind === "FREE_SHIPPING" && value !== null) {
        fail("value", t("errors.freeShippingNoValue"));
      }
      if (
        (v.minOrderValue.trim() !== "" && Number.isNaN(Number(v.minOrderValue))) ||
        Number(v.minOrderValue) < 0
      ) {
        fail("minOrderValue", t("errors.minOrderNegative"));
      }
      if (v.startsAt && v.expiresAt && new Date(v.expiresAt) <= new Date(v.startsAt)) {
        fail("expiresAt", t("errors.datesOrder"));
      }
    });
}

function toInput(v: FormValues): AdminCouponInput {
  return {
    marketplace: v.marketplace as Marketplace,
    code: v.code.trim(),
    title: v.title.trim(),
    kind: v.kind,
    ...(v.value.trim() !== "" && { value: Number(v.value) }),
    ...(v.minOrderValue.trim() !== "" && { minOrderValue: Number(v.minOrderValue) }),
    ...(v.terms.trim() !== "" && { terms: v.terms.trim() }),
    targetUrl: v.targetUrl.trim(),
    startsAt: new Date(v.startsAt).toISOString(),
    expiresAt: new Date(v.expiresAt).toISOString(),
    status: v.status,
  };
}

interface CouponFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly coupon: AdminCoupon | null;
  readonly onSaved: () => void;
}

export function CouponFormDialog({ open, onOpenChange, coupon, onSaved }: CouponFormDialogProps) {
  const t = useTranslations("Coupons.form");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const schema = useMemo(() => buildSchema(t), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  useEffect(() => {
    if (!open) {
      return;
    }
    setError("");
    reset(
      coupon
        ? {
            marketplace: coupon.marketplace,
            code: coupon.code ?? "",
            title: coupon.title,
            kind: coupon.kind as FormValues["kind"],
            value: coupon.value == null ? "" : String(coupon.value),
            minOrderValue: coupon.minOrderValue == null ? "" : String(coupon.minOrderValue),
            terms: coupon.terms ?? "",
            targetUrl: coupon.targetUrl,
            startsAt: toLocalInput(coupon.startsAt),
            expiresAt: toLocalInput(coupon.expiresAt),
            status: coupon.status,
          }
        : EMPTY
    );
  }, [open, coupon, reset]);

  const onSubmit = async (values: FormValues) => {
    setIsSaving(true);
    setError("");
    try {
      const input = toInput(values);
      if (coupon) {
        await updateAdminCoupon(coupon.id, input);
      } else {
        await createAdminCoupon(input);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, t("saveError")));
    } finally {
      setIsSaving(false);
    }
  };

  const field = (name: keyof FormValues, label: string, control: React.ReactElement) => {
    const message = errors[name]?.message;
    const errorId = `coupon-${name}-error`;
    return (
      <div>
        <Label htmlFor={`coupon-${name}`} className="mb-2 block text-sm font-medium">
          {label}
        </Label>
        {cloneElement(control, {
          "aria-invalid": message ? true : undefined,
          "aria-describedby": message ? errorId : undefined,
        })}
        {message && (
          <p id={errorId} role="alert" className="mt-1 text-sm text-destructive">
            {message}
          </p>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{coupon ? t("editTitle") : t("newTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("dialogDescription")}</DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form
          onSubmit={(e) => {
            void handleSubmit(onSubmit)(e);
          }}
          className="space-y-4"
          noValidate
        >
          {field(
            "marketplace",
            t("marketplace"),
            <select id="coupon-marketplace" className={FIELD_CLASS} {...register("marketplace")}>
              <option value="" />
              {SUPPORTED_MARKETPLACES.map((mp) => (
                <option key={mp} value={mp}>
                  {MARKETPLACE_LABEL[mp]}
                </option>
              ))}
            </select>
          )}
          {field("code", t("code"), <Input id="coupon-code" {...register("code")} />)}
          {field("title", t("title"), <Input id="coupon-title" {...register("title")} />)}
          {field(
            "kind",
            t("kind"),
            <select id="coupon-kind" className={FIELD_CLASS} {...register("kind")}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </select>
          )}
          {field(
            "value",
            t("value"),
            <Input id="coupon-value" type="number" step="any" {...register("value")} />
          )}
          {field(
            "minOrderValue",
            t("minOrder"),
            <Input
              id="coupon-minOrderValue"
              type="number"
              step="any"
              {...register("minOrderValue")}
            />
          )}
          {field(
            "terms",
            t("terms"),
            <textarea
              id="coupon-terms"
              rows={2}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              {...register("terms")}
            />
          )}
          {field(
            "targetUrl",
            t("targetUrl"),
            <Input id="coupon-targetUrl" type="url" {...register("targetUrl")} />
          )}
          {field(
            "startsAt",
            t("startsAt"),
            <Input id="coupon-startsAt" type="datetime-local" {...register("startsAt")} />
          )}
          {field(
            "expiresAt",
            t("expiresAt"),
            <Input id="coupon-expiresAt" type="datetime-local" {...register("expiresAt")} />
          )}
          {field(
            "status",
            t("status"),
            <select id="coupon-status" className={FIELD_CLASS} {...register("status")}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`statuses.${s}`)}
                </option>
              ))}
            </select>
          )}

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
