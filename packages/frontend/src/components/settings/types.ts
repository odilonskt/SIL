export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  requestsCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedApiKey extends ApiKey {
  key: string;
}

export type PlanTier = "STARTER" | "PRO" | "BUSINESS" | "ENTERPRISE";
export type BillingCycle = "MONTHLY" | "YEARLY";
export type SubscriptionStatus = "ACTIVE" | "CANCELED" | "EXPIRED" | "INACTIVE";
export type PaymentStatus = "PENDING" | "CONFIRMED" | "FAILED" | "REFUNDED";

export const PLAN_TIER_LABEL: Record<PlanTier, string> = {
  STARTER: "Iniciante",
  PRO: "Profissional",
  BUSINESS: "Agência",
  ENTERPRISE: "Enterprise",
};

export const BILLING_CYCLE_LABEL: Record<BillingCycle, string> = {
  MONTHLY: "mensal",
  YEARLY: "anual",
};

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  ACTIVE: "Ativa",
  CANCELED: "Cancelada",
  EXPIRED: "Expirada",
  INACTIVE: "Inativa",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmado",
  FAILED: "Falhou",
  REFUNDED: "Reembolsado",
};

export interface Plan {
  id: string;
  tier: PlanTier;
  billingCycle: BillingCycle;
  name: string;
  priceInCents: number;
  maxAffiliateLinksPerMonth: number | null;
  apiEnabled: boolean;
  maxApiRequestsPerMonth: number | null;
  maxPublicationsPerMonth: number | null;
  maxTeamMembers: number;
}

export interface CurrentSubscription {
  status: SubscriptionStatus;
  startedAt: string | null;
  expiresAt: string | null;
  plan: Plan;
}

export interface PaymentRecord {
  id: string;
  provider: string;
  amount: number;
  status: PaymentStatus;
  createdAt: string;
}

export interface MySubscriptionResponse {
  subscription: CurrentSubscription | null;
  payments: PaymentRecord[];
}
