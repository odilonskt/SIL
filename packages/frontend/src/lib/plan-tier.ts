import type { BillingCycle, PlanTier } from "@/components/settings/types";

// Tiers pagos que o backend conhece (schema Plan.tier); FREE não precisa de checkout.
const PAID_TIERS: readonly PlanTier[] = [
  "STARTER",
  "PRO",
  "BUSINESS",
  "ENTERPRISE",
  "GRUPOS_START",
  "GRUPOS_PLUS",
  "GRUPOS_PRO",
  "GRUPOS_MASTER",
];

/** Valor de `?plan=` vindo da URL: inválido vira null. É só uma dica de UI; o preço vem do backend pelo planId. */
export function parsePlanTier(value: unknown): PlanTier | null {
  return PAID_TIERS.find((t) => t === value) ?? null;
}

const PLAN_CHOICE_KEY = "sil.planChoice";

/** Tela de assinatura com o plano escolhido; o ciclo só aparece quando é anual (mensal é o padrão da tela). */
export function billingPath(tier: PlanTier, cycle?: BillingCycle | null): string {
  return `/settings/billing?plan=${tier}${cycle === "YEARLY" ? "&cycle=YEARLY" : ""}`;
}

/** Guarda o plano escolhido antes do cadastro; `null` apaga a escolha anterior. */
export function savePlanChoice(tier: PlanTier | null | undefined, cycle?: BillingCycle): void {
  try {
    if (tier) {
      localStorage.setItem(PLAN_CHOICE_KEY, cycle === "YEARLY" ? `${tier}:YEARLY` : tier);
    } else {
      localStorage.removeItem(PLAN_CHOICE_KEY);
    }
  } catch {
    // storage bloqueado: o usuário escolhe o plano de novo na tela de assinatura.
  }
}

/** Lê uma única vez (apaga), valida e devolve o caminho da assinatura: o valor do storage não é confiável. */
export function takePlanChoice(): string | null {
  try {
    const [rawTier, cycle] = (localStorage.getItem(PLAN_CHOICE_KEY) ?? "").split(":");
    localStorage.removeItem(PLAN_CHOICE_KEY);
    const tier = parsePlanTier(rawTier);
    const billingCycle = cycle === "YEARLY" ? "YEARLY" : "MONTHLY";
    return tier ? billingPath(tier, billingCycle) : null;
  } catch {
    return null;
  }
}

const RENEWAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Vence em até 7 dias (ou já venceu): a tela oferece renovar, já que não há renovação automática. */
export function isExpiringSoon(expiresAt: string | null | undefined): boolean {
  return !!expiresAt && new Date(expiresAt).getTime() - Date.now() <= RENEWAL_WINDOW_MS;
}
