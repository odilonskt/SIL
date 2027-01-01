import axios, { type AxiosError } from "axios";

import type { Marketplace } from "@/components/affiliate-links/types";
import type {
  CampaignStatus,
  ContentTemplate,
  SalesPost as TypedSalesPost,
  SalesPostStatus,
  SocialConnection,
} from "@/components/automations/types";
import type { MySubscriptionResponse, Plan } from "@/components/settings/types";
import { trackGaRequest } from "@/lib/ga";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export type OAuthProvider = "google";

/** URL do fluxo OAuth (redirect completo, não uma chamada via axios). */
export function getOAuthUrl(provider: OAuthProvider): string {
  return `${API_BASE_URL}/api/v1/auth/${provider}`;
}

/**
 * `UserProfile.imageUrl` guarda um caminho relativo (`/uploads/avatars/..`)
 * desde que o avatar passou a ser um upload de verdade — precisa da origem
 * da API na frente pra virar uma URL que o navegador consiga carregar.
 */
/** Avatar de quem ainda não enviou foto (arquivo em public/). */
export const DEFAULT_AVATAR = "/avatar-default.png";

const ANIMAL_AVATARS = [
  "/avatars/raposa.png",
  "/avatars/coruja.png",
  "/avatars/urso.png",
  "/avatars/coelho.png",
  "/avatars/gato.png",
] as const;

/** Um dos 5 animais do SIL, escolhido pelo id para o mesmo usuário ver sempre o mesmo; sem id, o avatar padrão. */
export function getDefaultAvatar(userId?: string): string {
  if (!userId) {
    return DEFAULT_AVATAR;
  }
  let hash = 0;
  for (const ch of userId) {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return ANIMAL_AVATARS[hash % ANIMAL_AVATARS.length];
}

export function getAvatarUrl(imageUrl: string | null | undefined): string | undefined {
  if (!imageUrl) {
    return undefined;
  }

  if (imageUrl.startsWith("/") && !imageUrl.startsWith("//")) {
    return `${API_BASE_URL}${imageUrl}`;
  }
  try {
    const url = new URL(imageUrl);
    return url.protocol === "https:" || url.origin === new URL(API_BASE_URL).origin
      ? imageUrl
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Um 401 em /auth/me é o sinal normal de "visitante sem sessão" — todo mount
 * do AuthProvider chama essa rota, inclusive em páginas públicas (home,
 * /login, /register, /terms...). Redirecionar nesse caso expulsaria
 * qualquer visitante anônimo dessas páginas na hora. Só um 401 de qualquer
 * outra rota indica uma sessão que era válida e expirou de fato.
 */
export function shouldRedirectToLogin(error: {
  response?: { status?: number };
  config?: { url?: string };
}): boolean {
  // /auth/me: visitante anônimo. /auth/login: credenciais erradas (o formulário mostra o erro, sem recarregar).
  const url = error.config?.url ?? "";
  const isAuthCheck = url.includes("/auth/me") || url.includes("/auth/login");
  return error.response?.status === 401 && !isAuthCheck;
}

/**
 * Sem timeout, uma API que não responde deixa a tela no skeleton para sempre. Com ele, a
 * requisição falha e as telas mostram o erro com "tentar novamente". 30 s cobre upload lento.
 */
export const API_TIMEOUT_MS = 30_000;

const api = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  withCredentials: true,
  timeout: API_TIMEOUT_MS,
});

const rawApi = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  withCredentials: true,
  timeout: API_TIMEOUT_MS,
});

api.interceptors.response.use(
  (response) => {
    trackGaRequest(response.config?.method, response.config?.url, response.config?.data);
    return response;
  },
  async (error: AxiosError) => {
    if (shouldRedirectToLogin(error) && typeof window !== "undefined") {
      // Um 401 solto de um widget não prova sessão expirada: só expulsa se /auth/me também negar.
      const sessionAlive = await rawApi.get("/auth/me").then(
        () => true,
        (meError: AxiosError) => meError.response?.status !== 401
      );
      if (!sessionAlive && window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default api;

// --- Cliente tipado do dashboard (única porta para esses endpoints) ---

export interface UserStats {
  totalLinks: number;
  totalClicks: number;
  totalCampaigns: number;
  activeCampaigns: number;
}

export interface ClicksByMarketplace {
  marketplace: string;
  clickCount: number;
}

export interface ClicksByCategory {
  categoryId: string;
  category: string;
  clickCount: number;
}

export interface TopProduct {
  productId: string;
  name: string;
  clickCount: number;
}

// --- Analytics por canal (#307/#308): contrato em openspec/changes/add-channel-analytics-and-plan-channels ---
export type ChannelAnalyticsPeriod = "weekly" | "monthly";

export interface ChannelClickPoint {
  /** Dia em UTC (ISO 8601). */
  bucket: string;
  /** null = "sem origem". */
  platform: string | null;
  clicks: number;
}

export interface ChannelAnalytics {
  period: ChannelAnalyticsPeriod;
  timezone: string;
  total: number;
  truncated: boolean;
  series: ChannelClickPoint[];
}

export interface AudienceAnalytics {
  period: ChannelAnalyticsPeriod;
  n: number;
  truncated: boolean;
  devices: { mobile: number; desktop: number; tablet: number; other: number };
  browsers: Record<string, number>;
}

export interface CorrelationBlock<T> {
  sufficient: boolean;
  n: number;
  /** Só existe quando `sufficient` é true. */
  series?: T[];
}

export interface CorrelationsAnalytics {
  period: ChannelAnalyticsPeriod;
  timezone: string;
  truncated: boolean;
  hourOfDay: CorrelationBlock<{ hour: number; clicks: number }>;
  channel: CorrelationBlock<{ platform: string | null; clicks: number }>;
}

export interface AutomationPipelineSummary {
  scheduled: number;
  queued: number;
  published: number;
  failed: number;
}

export interface SalesPost {
  id: string;
  message: string;
  imageUrl: string | null;
  status: string;
  createdAt: string;
  targets: {
    status: string;
    sentAt: string | null;
    errorMessage: string | null;
    connection: { platform: string; label: string };
  }[];
}

export interface ActivityItem {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

export interface ActivityPage {
  items: ActivityItem[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

/** Janela em dias aceita pelo backend; ausente = todo o período. */
export type AnalyticsDays = 7 | 30 | 90;
const daysParams = (days?: AnalyticsDays) => (days ? { params: { days } } : {});

export const getUserStats = async (days?: AnalyticsDays) =>
  (await api.get<UserStats>("/analytics/stats", daysParams(days))).data;

export const getClicksByMarketplace = async (days?: AnalyticsDays) =>
  (await api.get<ClicksByMarketplace[]>("/analytics/clicks-by-marketplace", daysParams(days))).data;

export const getClicksByCategory = async () =>
  (await api.get<ClicksByCategory[]>("/analytics/clicks-by-category")).data;

export const getTopProducts = async (days?: AnalyticsDays) =>
  (await api.get<TopProduct[]>("/analytics/top-products", daysParams(days))).data;

export const getChannelAnalytics = async (period: ChannelAnalyticsPeriod) =>
  (await api.get<ChannelAnalytics>("/analytics/channels", { params: { period } })).data;

export const getAudienceAnalytics = async (period: ChannelAnalyticsPeriod) =>
  (await api.get<AudienceAnalytics>("/analytics/audience", { params: { period } })).data;

export const getCorrelationsAnalytics = async (period: ChannelAnalyticsPeriod) =>
  (await api.get<CorrelationsAnalytics>("/analytics/correlations", { params: { period } })).data;

export const getAutomationPipelineSummary = async () =>
  (await api.get<AutomationPipelineSummary>("/automation/pipeline-summary")).data;

export const getSalesPosts = async () => (await api.get<SalesPost[]>("/automation/posts")).data;

/** Teto padrão e máximo de GET /automation/posts. */
export const SALES_POSTS_LIMIT = 50;

/** Fila de envios: o servidor filtra por situação (sem `status`, vêm todas). */
export const getSalesPostsByStatus = async (status?: SalesPostStatus) =>
  (await api.get<TypedSalesPost[]>("/automation/posts", { params: { status } })).data;

export const listSocialConnections = async () =>
  (await api.get<SocialConnection[]>("/automation/connections")).data;

export const getContentTemplates = async () =>
  (await api.get<ContentTemplate[]>("/content-templates")).data;

export interface CampaignOverview {
  id: string;
  name: string;
  status: CampaignStatus;
  /** Publicações enviadas. */
  publications: number;
  failedPublications: number;
  clicks: number;
}

export const getCampaignsOverview = async () =>
  (await api.get<{ campaigns: CampaignOverview[] }>("/analytics/campaigns")).data.campaigns;

export const getMySubscription = async () =>
  (await api.get<MySubscriptionResponse>("/payments/me")).data;

export const getPlans = async () => (await api.get<Plan[]>("/payments/plans")).data;

export const getMyActivity = async (page: number, limit: number) =>
  (await api.get<ActivityPage>("/activity/me", { params: { page, limit } })).data;
// --- Composer rápido e listas de canais (contratos dos PRs #381 e #376) ---

export interface ChannelListConnection {
  id: string;
  label: string;
  platform: string;
  isActive: boolean;
}

export interface ChannelList {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  items: { createdAt: string; socialConnection: ChannelListConnection }[];
}

export interface ComposeInput {
  productUrl: string;
  /** No máximo um entre `templateId` e `text`; sem os dois, o modelo é automático. */
  templateId?: string;
  text?: string;
  channelListId?: string;
  targetIds?: string[];
  mode?: "draft" | "publish" | "schedule";
  scheduledAt?: string;
  confirmDuplicate?: boolean;
}

export interface ComposePreview {
  connectionId: string;
  platform: string;
  label: string;
  text: string;
  charCount: number;
  warnings: string[];
}

export interface ComposeResult {
  salesPost: {
    id: string;
    status: string;
    message: string;
    imageUrl?: string | null;
    scheduledAt?: string | null;
  };
  /** `true` quando a mesma Idempotency-Key devolveu o post já criado (sem prévia nem link). */
  replayed?: boolean;
  affiliateLink: { id: string; marketplace: string; shortUrl: string };
  product: {
    title: string;
    price: number | null;
    originalPrice: number | null;
    imageUrl?: string | null;
    source: string;
  };
  warnings: string[];
  /** Modelo usado no texto (ausente em replay). */
  template?: { id: string; name: string; automatic: boolean };
  previews: ComposePreview[];
}

export interface GeneratedPromotion {
  affiliateLink: { id: string; marketplace: string; shortUrl: string };
  /** `null` quando a loja não dá os dados: o usuário escreve o texto. */
  product: ComposeResult["product"] | null;
  text: string;
  textSource: "ai" | "rules" | "manual";
  warnings: string[];
}

/** "Gerar promoção": nada é salvo; o texto revisado volta em `composeSalesPost` como `text`. */
export const generatePromotion = async (productUrl: string) =>
  (await api.post<GeneratedPromotion>("/sales-posts/generate", { productUrl })).data;

/** `idempotencyKey` é obrigatório no backend para `publish` e `schedule`. */
export const composeSalesPost = async (input: ComposeInput, idempotencyKey?: string) =>
  (
    await api.post<ComposeResult>(
      "/sales-posts/compose",
      input,
      idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined
    )
  ).data;

export const listChannelLists = async () => (await api.get<ChannelList[]>("/channel-lists")).data;

export const createChannelList = async (name: string) =>
  (await api.post<ChannelList>("/channel-lists", { name })).data;

export const renameChannelList = async (id: string, name: string) =>
  (await api.patch<ChannelList>(`/channel-lists/${id}`, { name })).data;

export const deleteChannelList = async (id: string) => {
  await api.delete(`/channel-lists/${id}`);
};

export const addChannelListItem = async (id: string, connectionId: string) =>
  (await api.post<ChannelList>(`/channel-lists/${id}/items`, { connectionId })).data;

export const removeChannelListItem = async (id: string, connectionId: string) =>
  (await api.delete<ChannelList>(`/channel-lists/${id}/items/${connectionId}`)).data;

/** OTHER só existe em oferta importada: sem valor e, em promoções, sem código. */
export type CouponKind = "PERCENT" | "FIXED" | "FREE_SHIPPING" | "OTHER";
export type CouponStatus = "ACTIVE" | "PAUSED";

/** Item de GET /coupons (só cupons ativos e dentro da validade). */
export interface Coupon {
  id: string;
  marketplace: Marketplace;
  code: string | null;
  title: string;
  kind: CouponKind;
  value: number | null;
  minOrderValue: number | null;
  terms: string | null;
  startsAt: string;
  expiresAt: string;
}

/** Linha completa de /admin/coupons. */
export interface AdminCoupon extends Coupon {
  /** Preenchido = importada de um provedor: o admin só pausa ou reativa. */
  providerId: string | null;
  targetUrl: string;
  status: CouponStatus;
  createdAt: string;
  updatedAt: string;
}

/** Corpo de POST/PATCH /admin/coupons; o servidor valida tudo de novo. */
export interface AdminCouponInput {
  marketplace: Marketplace;
  code: string;
  title: string;
  kind: CouponKind;
  value?: number;
  minOrderValue?: number;
  terms?: string;
  targetUrl: string;
  startsAt: string;
  expiresAt: string;
  status: CouponStatus;
}

/** Resposta de POST /coupons/:id/share (link de afiliado do usuário). */
export interface SharedCouponLink {
  id: string;
  marketplace: Marketplace;
  generatedUrl: string;
  shortUrl: string;
}

export interface CouponClicks {
  couponId: string;
  clickCount: number;
}

export interface MyReferral {
  code: string;
  link: string;
  signups: number;
  conversions: number;
}

export const listCoupons = async (params: { marketplace?: Marketplace; limit?: number } = {}) =>
  (await api.get<Coupon[]>("/coupons", { params })).data;

export const shareCoupon = async (id: string) =>
  (await api.post<SharedCouponLink>(`/coupons/${id}/share`)).data;

export const getCouponClicks = async () =>
  (await api.get<CouponClicks[]>("/analytics/coupons")).data;

export const listAdminCoupons = async () => (await api.get<AdminCoupon[]>("/admin/coupons")).data;

export const createAdminCoupon = async (input: AdminCouponInput) =>
  (await api.post<AdminCoupon>("/admin/coupons", input)).data;

export const updateAdminCoupon = async (id: string, input: Partial<AdminCouponInput>) =>
  (await api.patch<AdminCoupon>(`/admin/coupons/${id}`, input)).data;

export const deleteAdminCoupon = async (id: string) => {
  await api.delete(`/admin/coupons/${id}`);
};

export const getMyReferral = async () => (await api.get<MyReferral>("/referrals/me")).data;

export const validateReferral = async (code: string) =>
  (await api.get<{ valid: boolean }>("/referrals/validate", { params: { code } })).data.valid;

// --- Afiliações: esquema de campos, status e teste de conexão (marketplace-tags) ---

export type MarketplaceAvailability = "available" | "coming_soon";
export type MarketplaceTagStatus = "PENDING" | "CONNECTED" | "INVALID";

export interface MarketplaceProviderField {
  key: string;
  label: string;
  required: boolean;
  secret: boolean;
  maxLength: number;
  /** Expressão regular como texto (sem delimitadores), a mesma que o backend aplica. */
  pattern: string;
  helpUrl: string | null;
}

export interface MarketplaceProvider {
  marketplace: string;
  availability: MarketplaceAvailability;
  requiredFieldCount: number;
  fields: MarketplaceProviderField[];
}

/** Resumo da afiliação salva: o valor (ID ou segredo) nunca volta do servidor. */
export interface MarketplaceTagSummary {
  id: string;
  marketplace: string;
  updatedAt: string;
  status: MarketplaceTagStatus;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export interface MarketplaceTagTestResult {
  marketplace: string;
  status: MarketplaceTagStatus;
  /** `false` quando a loja não tem API para checar a tag: só o formato foi validado. */
  verified: boolean;
  message: string | null;
}

export const listMarketplaceProviders = async () =>
  (await api.get<MarketplaceProvider[]>("/marketplace-tags/providers")).data;

export const listMarketplaceTags = async () =>
  (await api.get<MarketplaceTagSummary[]>("/marketplace-tags")).data;

/** `affiliateTag`: o ID em texto puro (lojas simples) ou o JSON com todos os campos (Awin). */
export const saveMarketplaceTag = async (marketplace: string, affiliateTag: string) => {
  await api.put("/marketplace-tags", { marketplace, affiliateTag });
};

export const testMarketplaceTag = async (marketplace: string) =>
  (
    await api.post<MarketplaceTagTestResult>(
      `/marketplace-tags/${encodeURIComponent(marketplace)}/test`
    )
  ).data;

// --- Admin: monitoramento de IA e saúde do processo (GET /admin/monitoring/*) ---

export type AiMonitoringAlert = "ok" | "warning" | "exceeded";
export type ServiceStatus = "up" | "down";

/** Resumo do mês corrente (America/Sao_Paulo); o custo é estimativa, não a fatura do provedor. */
export interface AiMonitoringSummary {
  month: string;
  calls: number;
  promptTokens: number;
  outputTokens: number;
  estimatedCostBrl: number;
  budgetBrl: number;
  usagePercent: number;
  alert: AiMonitoringAlert;
}

/** Saúde da instância que respondeu: o uptime é por instância. */
export interface HealthMonitoring {
  version: string;
  uptimeSeconds: number;
  database: ServiceStatus;
  redis: ServiceStatus;
}

export const getAiMonitoring = async () =>
  (await api.get<AiMonitoringSummary>("/admin/monitoring/ai")).data;

export const getHealthMonitoring = async () =>
  (await api.get<HealthMonitoring>("/admin/monitoring/health")).data;

// --- Funil de vendas ---

export type FunnelStep = "pricing_view" | "subscribe_click";

/**
 * Contagem anônima de acessos, sem esperar resposta. `rawApi` porque um erro aqui (inclusive 401) não pode
 * redirecionar nem atrapalhar o clique.
 */
export function trackFunnelStep(step: FunnelStep): void {
  void rawApi.post("/payments/funnel", { step }).catch(() => {});
}

export interface SalesFunnel {
  days: number;
  pricingViews: number;
  subscribeClicks: number;
  checkoutsCreated: number;
  paid: number;
  pending: number;
  failed: number;
  expired: number;
}

export const getSalesFunnel = async () =>
  (await api.get<SalesFunnel>("/payments/admin/funnel", { params: { days: 30 } })).data;
