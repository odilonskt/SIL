"use client";

import { useCallback, useEffect, useState } from "react";

import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import {
  PAYMENT_BADGE,
  PAYMENT_STATUS_LABEL,
  type MySubscriptionResponse,
  type PaymentRecord,
} from "./types";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const WHEN = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short" });

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-end text-sm font-medium break-words">{children}</dd>
    </div>
  );
}

function ReceiptSkeleton() {
  return (
    <SkeletonRegion label="Carregando comprovante…" className="mx-auto max-w-xl">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="mt-6 h-72 w-full rounded-card" />
    </SkeletonRegion>
  );
}

type Load =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; payment: PaymentRecord | null };

/** Comprovante de um pagamento do usuário: lê o histórico de /payments/me e mostra só o que o registro tem. */
export function PaymentReceipt({ paymentId }: Readonly<{ paymentId: string }>) {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const { data } = await api.get<MySubscriptionResponse>("/payments/me");
      setState({ kind: "ready", payment: data.payments.find((p) => p.id === paymentId) ?? null });
    } catch (err) {
      setState({
        kind: "error",
        message: getApiErrorMessage(err, "Não foi possível carregar o comprovante."),
      });
    }
  }, [paymentId]);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  if (isAuthLoading) {
    return <ReceiptSkeleton />;
  }
  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver o comprovante." />;
  }

  const back = (
    <Link
      href="/settings/billing"
      className={buttonVariants({ variant: "ghost", className: "print:hidden" })}
    >
      <ArrowLeft className="me-2 size-4 rtl:-scale-x-100" aria-hidden="true" />
      Voltar ao histórico
    </Link>
  );

  if (state.kind === "loading") {
    return <ReceiptSkeleton />;
  }

  if (state.kind === "error") {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        {back}
        <LoadError message={state.message} onRetry={() => void load()} />
      </div>
    );
  }

  if (!state.payment) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        {back}
        <Card>
          <CardContent className="py-10 text-center">
            <h2 className="text-xl font-semibold">Comprovante não encontrado</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Esse pagamento não existe na sua conta. Volte ao histórico e escolha outro.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { payment } = state;
  return (
    <div className="mx-auto max-w-xl">
      <div className="flex items-center justify-between gap-3 print:hidden">
        {back}
        <Button type="button" variant="outline" onClick={() => window.print()}>
          <Printer className="me-2 size-4" aria-hidden="true" />
          Imprimir ou salvar em PDF
        </Button>
      </div>

      <Card className="mt-6 print:mt-0 print:border-0">
        <div className="p-card">
          <p className="text-sm font-medium text-muted-foreground">SIL</p>
          <h2 className="mt-1 text-3xl font-semibold tracking-tight">Comprovante de pagamento</h2>

          <div className="mt-8 flex items-end justify-between gap-4">
            <p className="text-4xl font-semibold tracking-tight tabular-nums">
              {BRL.format(payment.amount)}
            </p>
            <Badge dot variant={PAYMENT_BADGE[payment.status]}>
              {PAYMENT_STATUS_LABEL[payment.status]}
            </Badge>
          </div>

          <dl className="mt-8 divide-y divide-border border-y border-border">
            <Row label="Data">{WHEN.format(new Date(payment.createdAt))}</Row>
            <Row label="Forma de pagamento">
              {payment.provider === "mercadopago" ? "Mercado Pago" : payment.provider}
            </Row>
            <Row label="Código do pagamento">
              <span className="font-mono text-xs">{payment.id}</span>
            </Row>
          </dl>

          <p className="mt-6 text-xs text-muted-foreground">
            Este documento comprova o registro do pagamento no SIL. Ele não é uma nota fiscal.
          </p>
        </div>
      </Card>
    </div>
  );
}
