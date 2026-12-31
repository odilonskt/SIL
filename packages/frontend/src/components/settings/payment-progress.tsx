import { Check, Circle, CircleDot, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { PaymentRecord } from "./types";

const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

/** Pedido em aberto, recente ou de quem acabou de voltar do checkout; o resto fica no histórico. */
export function showsProgress(payment: PaymentRecord, checkoutStatus: string | null): boolean {
  // Voltando de uma recusa antes do aviso do Mercado Pago chegar, "aguardando" contradiria a tela.
  if (checkoutStatus === "failure" && payment.status === "PENDING") {
    return false;
  }
  return (
    payment.status === "PENDING" ||
    !!checkoutStatus ||
    Date.now() - Date.parse(payment.createdAt) < RECENT_MS
  );
}

type StepState = "done" | "current" | "todo" | "stopped";

const STATE_ICON = { done: Check, current: CircleDot, todo: Circle, stopped: X };
const STOPPED_LABEL = { FAILED: "failed", EXPIRED: "expired", REFUNDED: "refunded" } as const;

export function PaymentProgress({
  payment,
  planActive,
}: Readonly<{ payment: PaymentRecord; planActive: boolean }>) {
  const t = useTranslations("Payments.progress");
  const pack = payment.kind === "PUBLICATION_PACK";
  const last = t(pack ? "credited" : "active");

  let steps: [string, StepState][];
  if (payment.status === "PENDING") {
    const late = !!payment.expiresAt && Date.parse(payment.expiresAt) < Date.now();
    steps = [
      [t("created"), "done"],
      [t(late ? "pastDue" : "awaiting"), "current"],
      [t("approved"), "todo"],
      [last, "todo"],
    ];
  } else if (payment.status === "CONFIRMED") {
    steps = [
      [t("created"), "done"],
      [t("paid"), "done"],
      [t("approved"), "done"],
      [last, pack || planActive ? "done" : "current"],
    ];
  } else {
    // O caminho parou: nada de etapas futuras como se ainda fossem acontecer.
    steps = [
      [t("created"), "done"],
      [t(STOPPED_LABEL[payment.status]), "stopped"],
    ];
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3">
          {steps.map(([label, state]) => {
            const Icon = STATE_ICON[state];
            return (
              <li
                key={label}
                aria-current={state === "current" ? "step" : undefined}
                className={cn(
                  "flex items-start gap-3 text-sm",
                  state === "todo" && "text-muted-foreground",
                  state === "current" && "font-semibold"
                )}
              >
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    state === "done" && "text-success",
                    state === "stopped" && "text-destructive"
                  )}
                  aria-hidden="true"
                />
                <span>
                  {label}
                  {state === "done" && <span className="sr-only"> ({t("done")})</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
