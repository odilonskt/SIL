import type { SocialPlatform } from "@/components/automations/types";
import api from "@/lib/api";

/** Formas das respostas de `/bots/templates` (backend: `modules/bot-templates`, change `add-bot-templates`). */
export interface BotTemplate {
  id: string;
  name: string;
  description: string;
  body: string;
  platforms: SocialPlatform[];
  minTier: string;
  intervalMinutes: number;
  approvalMode: string;
  minPrice: number | null;
  maxPrice: number | null;
  minDiscountPercent: number | null;
  minRating: number | null;
}

export interface BotUsage {
  used: number;
  limit: number;
}

export interface ActivatedCampaign {
  id: string;
  name: string;
  status: string;
}

/** Chamadas de `/bots/templates`. Um só lugar: a tela não monta URL nem decide regra de plano. */
export const botTemplatesApi = {
  list: () => api.get<BotTemplate[]>("/bots/templates").then((r) => r.data),
  usage: () => api.get<BotUsage>("/bots/templates/usage").then((r) => r.data),
  activate: (id: string, connectionId: string) =>
    api
      .post<ActivatedCampaign>(`/bots/templates/${id}/activate`, { connectionId })
      .then((r) => r.data),
};

export type BotAnalyticsPeriod = "weekly" | "monthly";

/** Uma linha de `GET /analytics/bots`. `clicksPerSent` não é taxa de conversão: sem envios vem `null`. */
export interface BotAnalytics {
  botTemplateId: string;
  name: string;
  campaigns: number;
  sent: number;
  clicks: number;
  clicksPerSent: number | null;
  topProducts: { id: string; name: string; clicks: number }[];
}

export const botAnalyticsApi = {
  list: (period: BotAnalyticsPeriod) =>
    api
      .get<{ period: BotAnalyticsPeriod; bots: BotAnalytics[] }>(`/analytics/bots?period=${period}`)
      .then((r) => r.data.bots),
};

/** Modelo como o admin o vê (`/admin/bot-templates`): o do cliente mais dono, categorias e ativo. */
export interface AdminBotTemplate extends BotTemplate {
  categoryIds: string[];
  repeatCooldownHours: number;
  ownerUserId: string | null;
  owner: { id: string; name: string } | null;
  isActive: boolean;
}

/** Filtros da lista de admin; todos opcionais, vão como query para o backend. */
export interface AdminBotTemplateFilters {
  kind?: "generic" | "custom";
  isActive?: "true" | "false";
  minTier?: string;
}

/** Corpo de criar/editar; `ownerUserId` ausente = bot genérico do SIL. */
export interface BotTemplateInput {
  name: string;
  description: string;
  body: string;
  categoryIds: string[];
  platforms: SocialPlatform[];
  minTier: string;
  ownerUserId?: string;
  intervalMinutes: number;
  approvalMode: string;
  minPrice?: number;
  maxPrice?: number;
  minDiscountPercent?: number;
  minRating?: number;
  repeatCooldownHours: number;
  isActive: boolean;
}

export interface BotCategory {
  id: string;
  name: string;
}

export interface BotOwnerCandidate {
  id: string;
  name: string;
  email: string;
}

/** Chamadas de admin. Os filtros são aplicados pelo backend: a tela não filtra no cliente. */
export const adminBotTemplatesApi = {
  list: (filters: AdminBotTemplateFilters = {}) =>
    api
      .get<AdminBotTemplate[]>("/admin/bot-templates", {
        params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
      })
      .then((r) => r.data),
  create: (input: BotTemplateInput) =>
    api.post<AdminBotTemplate>("/admin/bot-templates", input).then((r) => r.data),
  update: (id: string, input: Partial<BotTemplateInput>) =>
    api.patch<AdminBotTemplate>(`/admin/bot-templates/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete(`/admin/bot-templates/${id}`).then(() => undefined),
  categories: () => api.get<BotCategory[]>("/categories").then((r) => r.data),
  searchUsers: (search: string) =>
    api
      .get<{ users: BotOwnerCandidate[] }>("/users", { params: { search, limit: 10 } })
      .then((r) => r.data.users),
};
