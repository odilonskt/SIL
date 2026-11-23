export type SocialPlatform =
  | "TELEGRAM"
  | "DISCORD"
  | "WHATSAPP"
  | "WHATSAPP_ZAPI"
  | "WHATSAPP_ASSISTED"
  | "INSTAGRAM"
  | "X"
  | "TIKTOK_SHOP"
  | "POSTIZ"
  | "WECHAT"
  | "WEIBO"
  | "VK"
  | "LINE"
  | "NOTION";

export const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  TELEGRAM: "Telegram",
  DISCORD: "Discord",
  WHATSAPP: "WhatsApp",
  WHATSAPP_ZAPI: "WhatsApp (grupos)",
  WHATSAPP_ASSISTED: "WhatsApp (envio assistido)",
  INSTAGRAM: "Instagram (Meta)",
  X: "X (Twitter)",
  TIKTOK_SHOP: "TikTok Shop",
  POSTIZ: "Postiz",
  WECHAT: "WeChat (China)",
  WEIBO: "Weibo (China)",
  VK: "VK (Rússia/Europa Oriental)",
  LINE: "LINE (Japão/Ásia)",
  NOTION: "Notion",
};

export interface SocialConnection {
  id: string;
  platform: SocialPlatform;
  label: string;
  isActive: boolean;
  createdAt: string;
}

export interface ContentTemplate {
  id: string;
  name: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export type CampaignStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "FAILED" | "COMPLETED";
export type CampaignApprovalMode = "AUTOMATIC" | "SEMI_AUTOMATIC" | "MANUAL";

export const APPROVAL_MODE_LABEL: Record<CampaignApprovalMode, string> = {
  AUTOMATIC: "Automático",
  SEMI_AUTOMATIC: "Semi-automático (requer aprovação)",
  MANUAL: 'Manual (só via "publicar agora")',
};

export const STATUS_LABEL: Record<CampaignStatus, string> = {
  DRAFT: "Rascunho",
  ACTIVE: "Ativa",
  PAUSED: "Pausada",
  FAILED: "Falhou",
  COMPLETED: "Concluída",
};

export interface Campaign {
  id: string;
  name: string;
  status: CampaignStatus;
  approvalMode: CampaignApprovalMode;
  templateId: string;
  connectionId: string;
  intervalMinutes: number;
  minPrice: number | null;
  maxPrice: number | null;
  minDiscountPercent: number | null;
  minRating: number | null;
  createdAt: string;
  updatedAt: string;
  template: ContentTemplate;
  connection: SocialConnection;
  products: { product: { id: string; name: string } }[];
}

export interface ProductOption {
  id: string;
  name: string;
  description: string;
}

export type SalesPostStatus = "DRAFT" | "SCHEDULED" | "ASSISTED" | "SENT" | "FAILED" | "CANCELED";

export interface SalesPostTargetSummary {
  id?: string;
  status: SalesPostStatus;
  sentAt: string | null;
  errorMessage: string | null;
  connection: { platform: SocialPlatform; label: string };
}

export interface SalesPost {
  id: string;
  message: string;
  imageUrl: string | null;
  status: SalesPostStatus;
  createdAt: string;
  targets: SalesPostTargetSummary[];
}
