export interface AffiliateLinkReportEntry {
  id: string;
  marketplace: string;
  product: { id: string; name: string } | null;
  clicks: number;
  createdAt: string;
}

export interface AffiliateLinkReport {
  totalLinks: number;
  totalClicks: number;
  links: AffiliateLinkReportEntry[];
}

export interface DashboardTotals {
  users: number;
  activeUsers: number;
  products: number;
  feedbacks: number;
  categories: number;
  likes: number;
  views: number;
  averageRating: number | null;
}

export interface TopProduct {
  id: string;
  name: string;
  category: { id: string; name: string } | null;
  _count: { feedbacks: number; views: number };
}

export interface DashboardReport {
  totals: DashboardTotals;
  topProducts: TopProduct[];
}

export type CampaignStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "FAILED" | "COMPLETED";

export interface CampaignReportEntry {
  id: string;
  name: string;
  status: CampaignStatus;
  publications: number;
  failedPublications: number;
  clicks: number;
  ctr: number | null;
}

export interface CampaignsOverviewReport {
  campaigns: CampaignReportEntry[];
}
