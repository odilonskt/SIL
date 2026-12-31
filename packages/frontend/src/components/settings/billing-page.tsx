"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { formatPlanPrice } from "@/components/pricing/pricing-matrix";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonCard, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { CONSENT_CHANGED_EVENT } from "@/lib/consent";
import { getApiErrorMessage } from "@/lib/errors";
import { trackGa, trackGaPurchases } from "@/lib/ga";
import { trackAd, trackPurchases } from "@/lib/pixels";
import { billingPath, isExpiringSoon, parsePlanTier } from "@/lib/plan-tier";
import { safeCheckoutUrl } from "@/lib/safe-redirect";

import { PaymentProgress, showsProgress } from "./payment-progress";
import { PaymentTrust } from "./payment-trust";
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

export function BillingPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const searchParams = useSearchParams();
  const checkoutStatus = searchParams.get("status");
  const chosenTier = parsePlanTier(searchParams.get("plan"));
  const chosenCycle = searchParams.get("cycle") === "YEARLY" ? "YEARLY" : "MONTHLY";
  const t = useTranslations("Payments");
  const tPricing = useTranslations("Pricing");
  const locale = useLocale();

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

  // Conversão de compra: sai do que a API mostra confirmado, nunca do endereço de retorno.
  useEffect(() => {
    if (!data) {
      return;
    }
    const send = () => {
      trackPurchases(data.payments);
      trackGaPurchases(data.payments);
    };
    send();
    window.addEventListener(CONSENT_CHANGED_EVENT, send);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, send);
  }, [data]);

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
    const plan = plans.find((p) => p.id === planId);
    const price = plan?.priceInCents;
    if (price) {
      trackAd({ name: "checkout_start", value: price / 100 });
      const item = { item_id: planId, item_name: plan?.name, price: price / 100 };
      trackGa({
        name: "begin_checkout",
        params: {
          value: price / 100,
          currency: "BRL",
          items: [{ ...item, item_category: "plano" }],
        },
      });
    }
    try {
      const response = await api.post<{ checkoutUrl: string }>("/payments/checkout", {
        planId,
      });
      const url = safeCheckoutUrl(response.data.checkoutUrl);
      if (!url) {
        setError(t("badCheckoutUrl"));
        setCheckingOutPlanId(null);
        return;
      }
      window.location.href = url;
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
    return (
      <SessionRequired
        message="Você precisa estar logado para ver sua assinatura."
        next={chosenTier ? billingPath(chosenTier, chosenCycle) : "/settings/billing"}
      />
    );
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
  const chosenPlan =
    plans.find((p) => p.tier === chosenTier && p.billingCycle === chosenCycle) ??
    plans.find((p) => p.tier === chosenTier);
  // Acabou de pagar: a tela diz o que fazer com o plano, em vez de terminar no "confirmado".
  const justPaid =
    (checkoutStatus === "success" || checkoutStatus === "pending") &&
    shownConfirmation === "confirmed" &&
    !isLoading;
  // Voltando do checkout, a ação da tela é acompanhar o pagamento, não começar outro.
  const showChosen = !!chosenPlan && !checkoutStatus;
  const isPaidPlan = !!subscription && subscription.plan.tier !== "FREE";
  const showRenew =
    !showChosen &&
    !checkoutStatus &&
    isPaidPlan &&
    subscription.status === "ACTIVE" &&
    !subscription.cancelAtPeriodEnd &&
    isExpiringSoon(subscription.expiresAt);
  const lapsed =
    subscription?.plan.tier === "FREE" &&
    !!data?.payments.some((p) => p.status === "CONFIRMED" && p.kind !== "PUBLICATION_PACK");
  const latestPayment = data?.payments[0];
  const supportLink = (
    <Link href="/help" className="ms-2 font-medium underline underline-offset-4">
      {t("support")}
    </Link>
  );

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

      <PageHeader
        className="mt-4"
        description="Seu plano atual, upgrade e histórico de pagamentos"
      />

      {checkoutStatus === "failure" && (
        <Alert className="mt-6">
          <AlertDescription>
            {t("failure")}
            <a href="#planos" className="ms-2 font-medium underline underline-offset-4">
              {t("retry")}
            </a>
            {supportLink}
          </AlertDescription>
        </Alert>
      )}

      {checkoutStatus === "pending" && !isLoading && (
        <Alert className="mt-6">
          <AlertDescription>
            {isPaymentConfirmed(data) ? t("confirmed") : t("pending")}
            {!isPaymentConfirmed(data) && (
              <Button type="button" variant="link" className="ms-2" onClick={() => void load()}>
                {t("refresh")}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {checkoutStatus === "success" && (
        <div role="status" aria-live="polite" className="mt-6">
          {!isLoading && (
            <Alert>
              <AlertDescription>{t(shownConfirmation)}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      {justPaid && (
        <nav aria-label={t("nextSteps")} className="mt-4 flex flex-wrap gap-2">
          <Link href="/bots" className={buttonVariants()}>
            {t("connectChannel")}
          </Link>
          <Link href="/affiliate-links" className={buttonVariants({ variant: "outline" })}>
            {t("createLink")}
          </Link>
        </nav>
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
          {latestPayment && showsProgress(latestPayment, checkoutStatus) && (
            <PaymentProgress
              payment={latestPayment}
              planActive={subscription?.status === "ACTIVE" && !subscription.expired && isPaidPlan}
            />
          )}

          {showChosen && (
            <Card className="border-primary">
              <CardHeader>
                <CardTitle className="text-xl">{t("chosenTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{chosenPlan.name}</span>
                  <span className="text-3xl font-semibold tabular-nums">
                    {formatPlanPrice(locale, chosenPlan.priceInCents)}
                    <span className="ms-1 text-sm font-normal text-muted-foreground">
                      {tPricing(chosenPlan.billingCycle === "YEARLY" ? "perYear" : "perMonth")}
                    </span>
                  </span>
                </div>
                <Button
                  type="button"
                  className="w-full"
                  disabled={checkingOutPlanId === chosenPlan.id}
                  onClick={() => {
                    void handleSubscribe(chosenPlan.id);
                  }}
                >
                  {checkingOutPlanId === chosenPlan.id ? t("redirecting") : t("pay")}
                </Button>
                <PaymentTrust plan />
                <a href="#planos" className="block text-sm underline underline-offset-4">
                  {t("changePlan")}
                </a>
              </CardContent>
            </Card>
          )}

          {showRenew && (
            <Alert>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {t(subscription.expired ? "ended" : "endsOn", {
                    plan: subscription.plan.name,
                    date: new Date(subscription.expiresAt!).toLocaleDateString(locale),
                  })}
                </span>
                <Button
                  type="button"
                  disabled={checkingOutPlanId === subscription.plan.id}
                  onClick={() => {
                    void handleSubscribe(subscription.plan.id);
                  }}
                >
                  {t(subscription.trial ? "subscribeNow" : "renewNow")}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {lapsed && !showChosen && (
            <Alert>
              <AlertDescription>
                {t("lapsed")}
                <a href="#planos" className="ms-2 font-medium underline underline-offset-4">
                  {t("seePlans")}
                </a>
              </AlertDescription>
            </Alert>
          )}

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
            <CardContent className="space-y-6">
              {!showChosen && <PaymentTrust plan />}
              {plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum plano disponível no momento.</p>
              ) : (
                <PlansSection
                  plans={plans}
                  currentPlanId={currentPlanId}
                  checkingOutPlanId={checkingOutPlanId}
                  chosenTier={chosenTier}
                  initialCycle={chosenCycle}
                  quiet={showChosen || showRenew || justPaid}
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
