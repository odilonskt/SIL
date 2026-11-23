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
