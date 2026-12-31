export type ApiKeyWriteAccess = "NONE" | "DRAFT" | "PUBLISH";

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  writeAccess?: ApiKeyWriteAccess;
  lastUsedAt: string | null;
  requestsCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedApiKey extends ApiKey {
  key: string;
}

export type PlanTier =
  | "FREE"
  | "STARTER"
  | "PRO"
  | "BUSINESS"
  | "ENTERPRISE"
  | "GRUPOS_START"
  | "GRUPOS_PLUS"
  | "GRUPOS_PRO"
  | "GRUPOS_MASTER";
export type BillingCycle = "MONTHLY" | "YEARLY";
export type SubscriptionStatus = "ACTIVE" | "CANCELED" | "EXPIRED" | "INACTIVE";
export type PaymentStatus = "PENDING" | "CONFIRMED" | "FAILED" | "REFUNDED" | "EXPIRED";

export const PLAN_TIER_LABEL: Record<PlanTier, string> = {
  FREE: "Grátis",
  STARTER: "Iniciante",
  PRO: "Profissional",
  BUSINESS: "Agência",
  ENTERPRISE: "Enterprise",
  GRUPOS_START: "Start (1 grupo)",
  GRUPOS_PLUS: "Plus (3 grupos)",
  GRUPOS_PRO: "Pro (5 grupos)",
  GRUPOS_MASTER: "Master (10 grupos)",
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
  EXPIRED: "Expirado",
};

/** Estado do pagamento: sempre cor e palavra, nunca o neon da marca (reservado à ação principal). */
export const PAYMENT_BADGE = {
  CONFIRMED: "success",
  PENDING: "warning",
  FAILED: "destructive",
  REFUNDED: "outline",
  EXPIRED: "outline",
} as const;

export interface Plan {
  maxActiveBots?: number;
  maxMonitors?: number;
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
  /** Opcionais: a matriz de preços só mostra a linha quando o backend os expõe (#291). */
  maxAiGenerationsPerMonth?: number | null;
  automaticModeEnabled?: boolean;
  /** Calculados pelo back-end em GET /payments/plans. */
  recommended?: boolean;
  yearlySavingsPercent?: number | null;
  activeGroups?: number | null;
}

export interface CurrentSubscription {
  status: SubscriptionStatus;
  startedAt: string | null;
  expiresAt: string | null;
  /** Já venceu, mas o job ainda não devolveu ao Grátis. */
  expired?: boolean;
  /** Teste grátis do cadastro (BR-PAY-022): ninguém pagou, então a tela não mostra preço. */
  trial?: boolean;
  /** Cancelada pelo usuário (BR-PAY-019): o acesso vai até `expiresAt`. */
  cancelAtPeriodEnd?: boolean;
  canceledAt?: string | null;
  plan: Plan;
}

export interface PaymentRecord {
  id: string;
  provider: string;
  amount: number;
  status: PaymentStatus;
  createdAt: string;
  /** Prazo do checkout enquanto PENDING. */
  expiresAt?: string | null;
  kind?: "PLAN" | "PUBLICATION_PACK";
}

export interface MySubscriptionResponse {
  subscription: CurrentSubscription | null;
  payments: PaymentRecord[];
}
