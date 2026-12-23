"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { ReferralCard } from "@/components/referrals/referral-card";
import { BillingSkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SkeletonCard, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { parsePlanTier } from "@/lib/plan-tier";
import { safeExternalRedirect } from "@/lib/safe-redirect";

import { PlansSection } from "./plans-section";
import {
  PAYMENT_BADGE,
  PAYMENT_STATUS_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  type MySubscriptionResponse,
  type Plan,
} from "./types";

function formatAmountToBRL(amount: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);
}

function getPlanButtonLabel(
  planId: string,
  currentPlanId: string | undefined,
  checkingOutPlanId: string | null
): string {
  if (checkingOutPlanId === planId) {
    return "Redirecionando...";
  }
  return currentPlanId === planId ? "Renovar" : "Assinar";
}

// Depois do redirect do checkout o webhook pode chegar alguns segundos depois: consulta o plano a cada 2 s, até 30 s.
const CONFIRM_POLL_INTERVAL_MS = 2000;
const CONFIRM_POLL_MAX_ATTEMPTS = 15;

type Confirmation = "idle" | "polling" | "confirmed" | "timeout";

/** O pagamento mais recente já foi confirmado pelo servidor e a assinatura está ativa. */
function isPaymentConfirmed(data: MySubscriptionResponse | null): boolean {
  return data?.payments[0]?.status === "CONFIRMED" && data.subscription?.status === "ACTIVE";
}

const CONFIRMATION_MESSAGE: Record<Exclude<Confirmation, "idle">, string> = {
  polling: "Estamos confirmando seu pagamento. Isso leva só alguns segundos...",
  confirmed: "Pagamento confirmado! Seu plano foi atualizado.",
  timeout: "Estamos confirmando seu pagamento, atualize em instantes.",
};

const CHECKOUT_STATUS_MESSAGE: Record<string, { text: string; destructive: boolean }> = {
  success: {
    text: "Pagamento aprovado! Seu plano deve atualizar em instantes.",
    destructive: false,
  },
  pending: { text: "Pagamento pendente de confirmação.", destructive: false },
  // a Stripe usa esta URL como cancel_url: sair do checkout não é pagamento recusado.
  failure: { text: "Você saiu do checkout sem concluir.", destructive: false },
};

export function BillingPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const searchParams = useSearchParams();
  const checkoutStatus = searchParams.get("status");
  const chosenTier = parsePlanTier(searchParams.get("plan"));

  const [data, setData] = useState<MySubscriptionResponse | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkingOutPlanId, setCheckingOutPlanId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>("idle");
  const pollStarted = useRef(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [savingCancel, setSavingCancel] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const [subscriptionRes, plansRes] = await Promise.all([
        api.get<MySubscriptionResponse>("/payments/me"),
        api.get<Plan[]>("/payments/plans"),
      ]);
      setData(subscriptionRes.data);
      setPlans(plansRes.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar sua assinatura"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  // `?status=success`: acompanha a confirmação sem recarregar a tela (nada de skeleton a cada consulta).
  useEffect(() => {
    if (checkoutStatus !== "success" || !user || isLoading || pollStarted.current) {
      return;
    }
    if (error) {
      return;
    }
    pollStarted.current = true;
    if (isPaymentConfirmed(data)) {
      return;
    }
    let attempts = 0;
    let inFlight = false;
    const timer = setInterval(() => {
      if (inFlight) {
        return;
      }
      attempts += 1;
      inFlight = true;
      api
        .get<MySubscriptionResponse>("/payments/me")
        .then((res) => {
          if (isPaymentConfirmed(res.data)) {
            setData(res.data);
            setConfirmation("confirmed");
            clearInterval(timer);
          }
        })
        .catch(() => {
          // Falha de rede numa consulta: tenta de novo no próximo ciclo.
        })
        .finally(() => {
          inFlight = false;
          if (attempts >= CONFIRM_POLL_MAX_ATTEMPTS) {
            clearInterval(timer);
            setConfirmation((current) => (current === "confirmed" ? current : "timeout"));
          }
        });
    }, CONFIRM_POLL_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      pollStarted.current = false;
    };
    // `data` é lido só no início: refazer o efeito a cada resposta reiniciaria o ciclo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutStatus, user, isLoading, error]);

  const handleSubscribe = async (planId: string) => {
    setCheckingOutPlanId(planId);
    setError("");
    try {
      const response = await api.post<{ checkoutUrl: string }>("/payments/checkout", {
        planId,
      });
      window.location.href = safeExternalRedirect(response.data.checkoutUrl);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao iniciar o checkout"));
      setCheckingOutPlanId(null);
    }
  };

  const handleCancelAtPeriodEnd = async (cancel: boolean) => {
    setSavingCancel(true);
    setError("");
    try {
      const response = await api.post<{ cancelAtPeriodEnd: boolean; canceledAt: string | null }>(
        `/payments/subscription/${cancel ? "cancel" : "reactivate"}`
      );
      setData((current) =>
        current?.subscription
          ? { ...current, subscription: { ...current.subscription, ...response.data } }
          : current
      );
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível atualizar a assinatura"));
    } finally {
      setSavingCancel(false);
      setConfirmingCancel(false);
    }
  };

  if (isAuthLoading) {
    return <BillingSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver sua assinatura." />;
  }

  const subscription = data?.subscription;
  const currentPlanId = subscription?.plan.id;
  const canCancel =
    subscription?.status === "ACTIVE" &&
    !subscription.expired &&
    !subscription.trial &&
    !!subscription.expiresAt &&
    subscription.plan.tier !== "FREE";
  const accessUntil = subscription?.expiresAt
    ? new Date(subscription.expiresAt).toLocaleDateString("pt-BR")
    : "";
  // "idle" em `?status=success` já é "consultando": nada de setState síncrono no efeito.
  let shownConfirmation: Exclude<Confirmation, "idle"> = "polling";
  if (confirmation !== "idle") {
    shownConfirmation = confirmation;
  } else if (isPaymentConfirmed(data)) {
    shownConfirmation = "confirmed";
  }
  const statusMessage = checkoutStatus ? CHECKOUT_STATUS_MESSAGE[checkoutStatus] : null;

  return (
    <div className="mx-auto max-w-3xl">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/settings">Configurações</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Assinatura e pagamentos</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Assinatura e pagamentos</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Seu plano atual, upgrade e histórico de pagamentos
      </p>

      {statusMessage && checkoutStatus !== "success" && (
        <Alert className="mt-6" variant={statusMessage.destructive ? "destructive" : "default"}>
          <AlertDescription>
            {statusMessage.text}
            {checkoutStatus === "failure" && (
              <a href="#planos" className="ms-2 font-medium underline underline-offset-4">
                Tentar de novo
              </a>
            )}
          </AlertDescription>
        </Alert>
      )}

      {checkoutStatus === "success" && (
        <div role="status" aria-live="polite" className="mt-6">
          {!isLoading && (
            <Alert>
              <AlertDescription>{CONFIRMATION_MESSAGE[shownConfirmation]}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      {error && (
        <Alert className="mt-6" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <SkeletonRegion className="mt-6">
          <SkeletonCard lines={3} />
        </SkeletonRegion>
      ) : (
        <div className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Plano atual</CardTitle>
            </CardHeader>
            <CardContent>
              {data?.subscription ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{data.subscription.plan.name}</span>
                      <Badge
                        dot
                        variant={data.subscription.status === "ACTIVE" ? "success" : "outline"}
                      >
                        {SUBSCRIPTION_STATUS_LABEL[data.subscription.status]}
                      </Badge>
                    </div>
                    {data.subscription.expiresAt && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {data.subscription.trial ? "Teste grátis até" : "Válido até"}{" "}
                        {new Date(data.subscription.expiresAt).toLocaleDateString("pt-BR")}
                      </p>
                    )}
                    {/* Sempre no DOM: região criada já com o texto pode não ser anunciada. */}
                    <p role="status" className="mt-1 text-sm">
                      {canCancel && data.subscription.cancelAtPeriodEnd
                        ? `Assinatura cancelada. O acesso continua até ${accessUntil}.`
                        : ""}
                    </p>
                  </div>
                  {canCancel &&
                    (data.subscription.cancelAtPeriodEnd ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={savingCancel}
                        onClick={() => {
                          void handleCancelAtPeriodEnd(false);
                        }}
                      >
                        Reativar assinatura
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setConfirmingCancel(true);
                        }}
                      >
                        Cancelar assinatura
                      </Button>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Você ainda não tem uma assinatura ativa. Escolha um plano abaixo.
                </p>
              )}
            </CardContent>
          </Card>

          <Card id="planos">
            <CardHeader>
              <CardTitle className="text-xl">Planos disponíveis</CardTitle>
            </CardHeader>
            <CardContent>
              {plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum plano disponível no momento.</p>
              ) : (
                <PlansSection
                  plans={plans}
                  currentPlanId={currentPlanId}
                  checkingOutPlanId={checkingOutPlanId}
                  chosenTier={chosenTier}
                  getButtonLabel={(id) => getPlanButtonLabel(id, currentPlanId, checkingOutPlanId)}
                  onSubscribe={(id) => {
                    void handleSubscribe(id);
                  }}
                />
              )}
            </CardContent>
          </Card>

          <ConfirmDialog
            open={confirmingCancel}
            title="Cancelar assinatura?"
            description={`O acesso ao plano continua até ${accessUntil} e depois a conta volta ao Grátis. Cancelar não devolve o valor pago; para pedir reembolso, fale com o suporte.`}
            confirmLabel="Cancelar assinatura"
            cancelLabel="Manter assinatura"
            destructive
            isPending={savingCancel}
            onConfirm={() => {
              void handleCancelAtPeriodEnd(true);
            }}
            onCancel={() => {
              // Com o envio em andamento, fechar daria a entender que desistiu.
              if (!savingCancel) {
                setConfirmingCancel(false);
              }
            }}
          />

          <ReferralCard />

          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Histórico de pagamentos</CardTitle>
            </CardHeader>
            <CardContent>
              {!data || data.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum pagamento registrado ainda.</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {data.payments.map((payment) => (
                    <li key={payment.id}>
                      <Link
                        href={`/settings/billing/comprovante/${payment.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-4 text-sm transition-colors duration-150 ease-out hover:bg-muted focus-visible:bg-muted focus-visible:outline-none motion-reduce:transition-none"
                      >
                        <div>
                          <span className="font-medium tabular-nums">
                            {formatAmountToBRL(payment.amount)}
                          </span>
                          <span className="ms-3 text-muted-foreground">
                            {new Date(payment.createdAt).toLocaleDateString("pt-BR")}
                          </span>
                        </div>
                        <span className="flex items-center gap-3">
                          <Badge dot variant={PAYMENT_BADGE[payment.status]}>
                            {PAYMENT_STATUS_LABEL[payment.status]}
                          </Badge>
                          <span className="text-muted-foreground">
                            <span className="sr-only">Ver comprovante</span>
                            <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
