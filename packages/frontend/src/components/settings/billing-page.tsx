"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";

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
import { SkeletonCard, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { parsePlanTier } from "@/lib/plan-tier";
import { safeExternalRedirect } from "@/lib/safe-redirect";

import {
  BILLING_CYCLE_LABEL,
  PAYMENT_BADGE,
  PAYMENT_STATUS_LABEL,
  PLAN_TIER_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  type MySubscriptionResponse,
  type Plan,
} from "./types";

function formatCentsToBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function formatAmountToBRL(amount: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);
}

function getPlanButtonLabel(
  planId: string,
  currentPlanId: string | undefined,
  checkingOutPlanId: string | null
): string {
  if (currentPlanId === planId) {
    return "Plano atual";
  }
  if (checkingOutPlanId === planId) {
    return "Redirecionando...";
  }
  return "Assinar";
}

const CHECKOUT_STATUS_MESSAGE: Record<string, { text: string; destructive: boolean }> = {
  success: {
    text: "Pagamento aprovado! Seu plano deve atualizar em instantes.",
    destructive: false,
  },
  pending: { text: "Pagamento pendente de confirmação.", destructive: false },
  failure: { text: "O pagamento não foi concluído.", destructive: true },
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

  if (isAuthLoading) {
    return <BillingSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver sua assinatura." />;
  }

  const currentPlanId = data?.subscription?.plan.id;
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

      {statusMessage && (
        <Alert className="mt-6" variant={statusMessage.destructive ? "destructive" : "default"}>
          <AlertDescription>{statusMessage.text}</AlertDescription>
        </Alert>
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
                        Válido até{" "}
                        {new Date(data.subscription.expiresAt).toLocaleDateString("pt-BR")}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Você ainda não tem uma assinatura ativa. Escolha um plano abaixo.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Planos disponíveis</CardTitle>
            </CardHeader>
            <CardContent>
              {plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum plano disponível no momento.</p>
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2">
                  {plans.map((plan) => (
                    <li
                      key={plan.id}
                      className={`rounded-lg border p-4 ${plan.tier === chosenTier ? "border-primary" : "border-border"}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium">
                          {PLAN_TIER_LABEL[plan.tier]}
                          {plan.tier === chosenTier && " (plano escolhido)"}
                        </span>
                        <Badge variant="secondary">{BILLING_CYCLE_LABEL[plan.billingCycle]}</Badge>
                      </div>
                      <p className="mt-2 text-2xl font-bold">
                        {formatCentsToBRL(plan.priceInCents)}
                      </p>
                      <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                        <li>
                          {plan.maxAffiliateLinksPerMonth
                            ? `${plan.maxAffiliateLinksPerMonth} links de afiliado/mês`
                            : "Links de afiliado ilimitados"}
                        </li>
                        <li>{plan.apiEnabled ? "Acesso à API" : "Sem acesso à API"}</li>
                        {plan.apiEnabled && (
                          <li>
                            {plan.maxPublicationsPerMonth
                              ? `${plan.maxPublicationsPerMonth} publicações de automação/mês`
                              : "Publicações de automação ilimitadas"}
                          </li>
                        )}
                        <li>
                          {plan.maxTeamMembers > 1
                            ? `Até ${plan.maxTeamMembers} membros de equipe`
                            : "1 usuário"}
                        </li>
                      </ul>
                      <Button
                        className="mt-4 w-full"
                        variant={currentPlanId === plan.id ? "outline" : "default"}
                        disabled={currentPlanId === plan.id || checkingOutPlanId === plan.id}
                        onClick={() => {
                          void handleSubscribe(plan.id);
                        }}
                      >
                        {getPlanButtonLabel(plan.id, currentPlanId, checkingOutPlanId)}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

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
