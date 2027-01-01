"use client";

import { useState } from "react";

import {
  Building2,
  Check,
  Crown,
  Gift,
  Minus,
  Network,
  Rocket,
  User,
  Users,
  UsersRound,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { PLAN_TIER_LABEL, type BillingCycle, type Plan, type PlanTier } from "./types";

const TIER_ICON: Record<PlanTier, LucideIcon> = {
  FREE: Gift,
  STARTER: Rocket,
  PRO: Zap,
  BUSINESS: Building2,
  ENTERPRISE: Crown,
  GRUPOS_START: User,
  GRUPOS_PLUS: Users,
  GRUPOS_PRO: UsersRound,
  GRUPOS_MASTER: Network,
};

const GROUP_TIERS: PlanTier[] = ["GRUPOS_START", "GRUPOS_PLUS", "GRUPOS_PRO", "GRUPOS_MASTER"];

const CYCLE_SUFFIX: Record<BillingCycle, string> = { MONTHLY: "/mês", YEARLY: "/ano" };

const brl = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

/** Um plano por tier no ciclo escolhido; tier que só existe no outro ciclo aparece nele, marcado. */
function pickPlans(plans: Plan[], cycle: BillingCycle): { plan: Plan; onlyOtherCycle: boolean }[] {
  const tiers = [...new Set(plans.map((p) => p.tier))];
  return tiers
    .flatMap((tier) => {
      const ofTier = plans.filter((p) => p.tier === tier);
      const exact = ofTier.find((p) => p.billingCycle === cycle);
      if (exact) {
        return [{ plan: exact, onlyOtherCycle: false }];
      }
      // FREE é sempre mensal e vale nos dois ciclos, sem aviso.
      return [{ plan: ofTier[0], onlyOtherCycle: tier !== "FREE" }];
    })
    .toSorted((a, b) => a.plan.priceInCents - b.plan.priceInCents);
}

function features(plan: Plan): { text: string; included: boolean }[] {
  // sem automação não há publicação (BR-PUB-003): `null` ali não é "ilimitado".
  const automation = plan.automaticModeEnabled !== false;
  let publications = "Publicações de automação: não incluído";
  if (automation) {
    publications = plan.maxPublicationsPerMonth
      ? `${plan.maxPublicationsPerMonth} publicações de automação/mês`
      : "Publicações de automação ilimitadas";
  }
  return [
    {
      text: plan.maxAffiliateLinksPerMonth
        ? `${plan.maxAffiliateLinksPerMonth} links de afiliado/mês`
        : "Links de afiliado ilimitados",
      included: true,
    },
    { text: plan.apiEnabled ? "Acesso à API" : "Sem acesso à API", included: plan.apiEnabled },
    { text: publications, included: automation },
    // Só aparecem em quem inclui: "0" não vira linha riscada nos planos por recursos.
    ...(plan.maxActiveBots
      ? [{ text: `Até ${plan.maxActiveBots} bots prontos ativos`, included: true }]
      : []),
    ...(plan.maxMonitors ? [{ text: "Monitor de grupos", included: true }] : []),
  ];
}

interface PlanCardProps {
  plan: Plan;
  onlyOtherCycle: boolean;
  isCurrent: boolean;
  isChosen: boolean;
  buttonLabel: string;
  busy: boolean;
  quiet: boolean;
  onSubscribe: (planId: string) => void;
}

function PlanOption({
  plan,
  onlyOtherCycle,
  isCurrent,
  isChosen,
  buttonLabel,
  busy,
  quiet,
  onSubscribe,
}: Readonly<PlanCardProps>) {
  const Icon = TIER_ICON[plan.tier];
  const isFree = plan.priceInCents === 0;
  return (
    <li
      className={cn(
        "flex flex-col rounded-lg border bg-card p-4",
        isChosen || plan.recommended ? "border-primary" : "border-border"
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <h4 className="font-medium">{PLAN_TIER_LABEL[plan.tier]}</h4>
        {plan.recommended && <Badge>Recomendado</Badge>}
        {isChosen && <Badge variant="outline">Plano escolhido</Badge>}
        {onlyOtherCycle && (
          <Badge variant="secondary">
            {plan.billingCycle === "YEARLY" ? "Só anual" : "Só mensal"}
          </Badge>
        )}
      </div>
      <p className="mt-3 text-3xl font-bold tabular-nums">
        {brl(plan.priceInCents)}
        {!isFree && (
          <span className="ms-1 text-sm font-normal text-muted-foreground">
            {CYCLE_SUFFIX[plan.billingCycle]}
          </span>
        )}
      </p>
      {plan.billingCycle === "YEARLY" && !isFree && (
        <p className="text-sm text-muted-foreground">
          equivale a {brl(Math.round(plan.priceInCents / 12))}/mês
        </p>
      )}
      <ul className="mt-4 flex-1 space-y-2 text-sm">
        {features(plan).map(({ text, included }) => (
          <li key={text} className="flex items-start gap-2">
            {included ? (
              <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            ) : (
              <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span>{text}</span>
          </li>
        ))}
      </ul>
      {isFree ? (
        isCurrent && <p className="mt-4 text-sm text-muted-foreground">Plano atual</p>
      ) : (
        <Button
          className="mt-4 w-full"
          // Neon só no plano em destaque (recomendado ou escolhido); os outros ficam em contorno.
          variant={!isCurrent && !quiet && (plan.recommended || isChosen) ? "default" : "outline"}
          disabled={busy}
          onClick={() => onSubscribe(plan.id)}
        >
          {buttonLabel}
        </Button>
      )}
    </li>
  );
}

interface PlansSectionProps {
  plans: Plan[];
  currentPlanId: string | undefined;
  checkingOutPlanId: string | null;
  chosenTier: PlanTier | null | undefined;
  getButtonLabel: (planId: string) => string;
  onSubscribe: (planId: string) => void;
  initialCycle?: BillingCycle;
  /** Já há uma ação principal acima: os botões da lista deixam de ser verdes. */
  quiet?: boolean;
}

export function PlansSection({
  plans,
  currentPlanId,
  checkingOutPlanId,
  chosenTier,
  getButtonLabel,
  onSubscribe,
  initialCycle = "MONTHLY",
  quiet = false,
}: Readonly<PlansSectionProps>) {
  const [cycle, setCycle] = useState<BillingCycle>(initialCycle);
  const picked = pickPlans(plans, cycle);
  const savings = Math.max(0, ...plans.map((p) => p.yearlySavingsPercent ?? 0));
  const groups = [
    { title: "Por recursos", items: picked.filter((p) => !GROUP_TIERS.includes(p.plan.tier)) },
    {
      title: "Por grupos de WhatsApp",
      items: picked.filter((p) => GROUP_TIERS.includes(p.plan.tier)),
    },
  ].filter((g) => g.items.length > 0);

  const cycles: { value: BillingCycle; label: string }[] = [
    { value: "MONTHLY", label: "Mensal" },
    { value: "YEARLY", label: "Anual" },
  ];

  return (
    <div className="space-y-6">
      <div
        role="group"
        aria-label="Ciclo de cobrança"
        className="flex flex-wrap items-center gap-3"
      >
        <div className="inline-flex rounded-lg border border-border bg-muted p-1">
          {cycles.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={cycle === value}
              onClick={() => setCycle(value)}
              className={cn(
                "min-h-11 rounded-md px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:transition-none",
                cycle === value
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {savings > 0 && (
          <Badge variant="success">Anual: economize até {savings}% vs. 12x o mensal</Badge>
        )}
      </div>

      {groups.map(({ title, items }) => (
        <section key={title} aria-label={title} className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map(({ plan, onlyOtherCycle }) => (
              <PlanOption
                key={plan.id}
                plan={plan}
                onlyOtherCycle={onlyOtherCycle}
                isCurrent={currentPlanId === plan.id}
                isChosen={plan.tier === chosenTier}
                buttonLabel={getButtonLabel(plan.id)}
                busy={checkingOutPlanId === plan.id}
                quiet={quiet}
                onSubscribe={onSubscribe}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
