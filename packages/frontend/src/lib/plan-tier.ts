import type { PlanTier } from "@/components/settings/types";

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

/** Guarda o plano escolhido antes do cadastro; `null` apaga a escolha anterior. */
export function savePlanChoice(tier: PlanTier | null | undefined): void {
  try {
    if (tier) {
      localStorage.setItem(PLAN_CHOICE_KEY, tier);
    } else {
      localStorage.removeItem(PLAN_CHOICE_KEY);
    }
  } catch {
    // storage bloqueado: o usuário escolhe o plano de novo na tela de assinatura.
  }
}

/** Lê uma única vez (apaga) e valida: o valor do storage não é confiável. */
export function takePlanChoice(): PlanTier | null {
  try {
    const tier = parsePlanTier(localStorage.getItem(PLAN_CHOICE_KEY));
    localStorage.removeItem(PLAN_CHOICE_KEY);
    return tier;
  } catch {
    return null;
  }
}
