import type { WizardFormData } from "./wizard-schema";

export interface CampaignPayload {
  name: string;
  connectionId: string;
  templateId: string;
  productIds: string[];
  intervalMinutes: number;
  approvalMode: WizardFormData["approvalMode"];
  minPrice: number | undefined;
  maxPrice: number | undefined;
  minDiscountPercent: number | undefined;
  minRating: number | undefined;
}

/** Corpo do POST /campaigns: os filtros opcionais viram número só quando preenchidos. */
export function toCampaignPayload(data: WizardFormData): CampaignPayload {
  return {
    name: data.name,
    connectionId: data.connectionId,
    templateId: data.templateId,
    productIds: data.productIds,
    intervalMinutes: Number(data.intervalMinutes),
    approvalMode: data.approvalMode,
    minPrice: data.minPrice ? Number(data.minPrice) : undefined,
    maxPrice: data.maxPrice ? Number(data.maxPrice) : undefined,
    minDiscountPercent: data.minDiscountPercent ? Number(data.minDiscountPercent) : undefined,
    minRating: data.minRating ? Number(data.minRating) : undefined,
  };
}
