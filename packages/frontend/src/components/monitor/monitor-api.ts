import type { Marketplace } from "@/components/affiliate-links/types";
import type { SocialPlatform } from "@/components/automations/types";
import api from "@/lib/api";

/** Formas das respostas de `/monitors/*` (backend: `modules/offer-monitor`). */
export type MonitorStatus = "ACTIVE" | "PAUSED" | "PAUSED_BY_GUARD";

export interface MonitorSource {
  id: string;
  kind: "WHATSAPP_GROUP" | "PAGE_SCAN";
  groupId: string | null;
  url: string | null;
  status: "ACTIVE" | "BLOCKED_BY_SITE" | "DISABLED";
}

export interface Monitor {
  id: string;
  name: string;
  status: MonitorStatus;
  destinationPlatform: SocialPlatform;
  intervalSeconds: number;
  windowStartHour: number;
  windowEndHour: number;
  sources: MonitorSource[];
}

export interface MonitorLimits {
  plan: { maxMonitors: number; maxSourcesPerMonitor: number; monitorsUsed: number };
  intervalFloorSeconds: { whatsapp: number; other: number };
  quietHours: { startHour: number; endHour: number; timeZone: string };
  maxSourceGroups: number;
  maxScanUrls: number;
  lockedOut: boolean;
}

export interface MonitorOffer {
  id: string;
  url: string;
  status: "QUEUED" | "PUBLISHED" | "DISCARDED";
  discardReason: string | null;
  createdAt: string;
}

export interface MonitorDashboard {
  last24h: Partial<Record<MonitorOffer["status"], number>>;
  currentHold: "OUTSIDE_WINDOW" | "QUIET_HOURS" | null;
  recentOffers: MonitorOffer[];
}

export interface NewMonitorBody {
  acceptedRisk: boolean;
  name: string;
  destinationConnectionId: string;
  intervalSeconds: number;
  windowStartHour: number;
  windowEndHour: number;
  minDiscountPct: number;
  keywords: string[];
  stores: Marketplace[];
  sources: ({ kind: "WHATSAPP_GROUP"; groupId: string } | { kind: "PAGE_SCAN"; url: string })[];
}

export const monitorApi = {
  limits: () => api.get<MonitorLimits>("/monitors/limits").then((r) => r.data),
  list: () => api.get<Monitor[]>("/monitors").then((r) => r.data),
  dashboard: (id: string) =>
    api.get<MonitorDashboard>(`/monitors/${id}/dashboard`).then((r) => r.data),
  create: (body: NewMonitorBody) => api.post<Monitor>("/monitors", body).then((r) => r.data),
  pause: (id: string) => api.post(`/monitors/${id}/pause`).then(() => undefined),
  resume: (id: string) => api.post(`/monitors/${id}/resume`).then(() => undefined),
  remove: (id: string) => api.delete(`/monitors/${id}`).then(() => undefined),
};
