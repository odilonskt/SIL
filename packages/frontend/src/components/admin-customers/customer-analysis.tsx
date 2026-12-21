"use client";

import { useCallback, useEffect, useState } from "react";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { PERIODS, parsePeriod, usePlanLabel } from "./customer-metrics";

/** Resposta de GET /admin/customers/:id/analysis (BR-ADM-003): só contagens e estados, nunca conteúdo. */
export interface CustomerAnalysis {
  period: number;
  customer: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    emailVerified: boolean;
    twoFactorEnabled: boolean;
    createdAt: string;
    lastLoginAt: string | null;
  };
  plan: {
    tier: string | null;
    status: string | null;
    expiresAt: string | null;
    trial: boolean;
    valid: boolean;
  };
  usage: {
    affiliateLinks: { total: number; inPeriod: number };
    clicksInPeriod: number;
    publicationsInPeriod: { sent: number; failed: number; scheduled: number };
    campaigns: { total: number; active: number };
    activeConnections: number;
    aiInPeriod: { text: number; chat: number; canvas: number };
    canvasDesigns: number;
    supportTickets: { open: number; total: number };
  };
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: CustomerAnalysis };

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

function UsageCard({
  label,
  value,
  detail,
}: Readonly<{ label: string; value: number; detail?: string }>) {
  return (
    <Card>
      <CardContent className="space-y-1 p-4">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums text-foreground">{value}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </CardContent>
    </Card>
  );
}

/** Análise de um cliente para o admin: conta, plano e uso no período (7, 30 ou 90 dias, na URL). */
export function CustomerAnalysisView({ customerId }: Readonly<{ customerId: string }>) {
  const t = useTranslations("AdminCustomers");
  const ta = useTranslations("AdminCustomers.analysis");
  const format = useFormatter();
  const planLabel = usePlanLabel();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const period = parsePeriod(searchParams.get("period"));
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setState({ status: "loading" });
      api
        .get<CustomerAnalysis>(`admin/customers/${encodeURIComponent(customerId)}/analysis`, {
          params: { period },
          signal,
        })
        .then((res) => setState({ status: "ready", data: res.data }))
        .catch((err: unknown) => {
          if (signal?.aborted) {
            return;
          }
          const notFound = getApiErrorStatus(err) === 404;
          setState({
            status: "error",
            message: notFound ? ta("notFound") : getApiErrorMessage(err, ta("error")),
          });
        });
    },
    [customerId, period, ta]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });
  const dateTime = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  const back = (
    <Link
      href="/admin/clientes"
      className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
    >
      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
      {ta("back")}
    </Link>
  );

  if (state.status === "loading") {
    return (
      <SkeletonRegion label={t("loading")} className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </SkeletonRegion>
    );
  }

  if (state.status === "error") {
    return (
      <div className="space-y-4">
        {back}
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
        <Button variant="outline" className="h-11" onClick={() => load()}>
          {t("retry")}
        </Button>
      </div>
    );
  }

  const { customer, plan, usage } = state.data;
  const setPeriod = (next: string) => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("period", next);
    router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
  };

  let planDetail = ta("noExpiry");
  if (plan.expiresAt) {
    planDetail = plan.valid ? ta("validUntil", { date: date(plan.expiresAt) }) : ta("expired");
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        {back}
        <h1 className="text-2xl font-semibold text-foreground">{ta("title")}</h1>
        {/* Texto puro: nome e e-mail vêm do cliente. */}
        <p className="text-sm text-muted-foreground">
          {customer.name} · {customer.email}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{ta("account")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              <Row label={t("status")}>
                <Badge variant={customer.isActive ? "secondary" : "outline"}>
                  {customer.isActive ? ta("accountActive") : ta("accountInactive")}
                </Badge>
              </Row>
              <Row label={ta("signupAt")}>{date(customer.createdAt)}</Row>
              <Row label={ta("lastLogin")}>
                {customer.lastLoginAt ? dateTime(customer.lastLoginAt) : ta("never")}
              </Row>
              <Row label={ta("emailVerified")}>{customer.emailVerified ? ta("yes") : ta("no")}</Row>
              <Row label={ta("twoFactor")}>{customer.twoFactorEnabled ? ta("yes") : ta("no")}</Row>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{ta("planTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold text-foreground">
                {planLabel(plan.valid ? plan.tier : null)}
              </span>
              {plan.trial && plan.valid && <Badge variant="secondary">{ta("trial")}</Badge>}
            </div>
            {plan.tier && <p className="text-sm text-muted-foreground">{planDetail}</p>}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="usage-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="usage-title" className="text-lg font-semibold text-foreground">
              {ta("usageTitle", { days: Number(period) })}
            </h2>
            <p className="text-sm text-muted-foreground">{ta("usageDef")}</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("period")}
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="h-11 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  {t("periodDays", { days: Number(p) })}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <UsageCard
            label={ta("links")}
            value={usage.affiliateLinks.inPeriod}
            detail={ta("linksValue", usage.affiliateLinks)}
          />
          <UsageCard label={ta("clicks")} value={usage.clicksInPeriod} />
          <UsageCard
            label={ta("publications")}
            value={usage.publicationsInPeriod.sent}
            detail={ta("publicationsValue", usage.publicationsInPeriod)}
          />
          <UsageCard
            label={ta("campaigns")}
            value={usage.campaigns.active}
            detail={ta("campaignsValue", usage.campaigns)}
          />
          <UsageCard label={ta("connections")} value={usage.activeConnections} />
          <UsageCard
            label={ta("ai")}
            value={usage.aiInPeriod.text + usage.aiInPeriod.chat + usage.aiInPeriod.canvas}
            detail={ta("aiValue", usage.aiInPeriod)}
          />
          <UsageCard label={ta("canvas")} value={usage.canvasDesigns} />
          <UsageCard
            label={ta("tickets")}
            value={usage.supportTickets.open}
            detail={ta("ticketsValue", usage.supportTickets)}
          />
        </div>
      </section>
    </div>
  );
}
