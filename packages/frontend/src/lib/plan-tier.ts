import type { PlanTier } from "@/components/settings/types";

// Tiers pagos que o backend conhece (schema Plan.tier); FREE não precisa de checkout.
const PAID_TIERS: readonly PlanTier[] = ["STARTER", "PRO", "BUSINESS", "ENTERPRISE"];

/** Valor de `?plan=` vindo da URL: inválido vira null. É só uma dica de UI; o preço vem do backend pelo planId. */
export function parsePlanTier(value: unknown): PlanTier | null {
  return PAID_TIERS.find((t) => t === value) ?? null;
}
