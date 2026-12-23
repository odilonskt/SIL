import type { Marketplace } from "@/components/affiliate-links/types";
import type { SocialConnection, SocialPlatform } from "@/components/automations/types";

import type { MonitorLimits, NewMonitorBody } from "./monitor-api";

/** Canais que publicam sozinhos (o envio assistido espera a pessoa, não serve para monitor). */
export const DESTINATIONS: ReadonlySet<SocialPlatform> = new Set([
  "WHATSAPP_ZAPI",
  "TELEGRAM",
  "DISCORD",
]);

/** O formulário guarda texto, como os campos; a conversão fica em `toBody`. */
export interface Draft {
  pages: string;
  useGroups: boolean;
  groupIds: string[];
  name: string;
  destinationId: string;
  intervalMinutes: string;
  startHour: string;
  endHour: string;
  stores: Marketplace[];
  minDiscountPct: string;
  keywords: string;
  acceptedRisk: boolean;
}

export const EMPTY_DRAFT: Draft = {
  pages: "",
  useGroups: false,
  groupIds: [],
  name: "",
  destinationId: "",
  intervalMinutes: "10",
  startHour: "8",
  endHour: "22",
  stores: [],
  minDiscountPct: "0",
  keywords: "",
  acceptedRisk: false,
};

/** Mudar origens ou destino muda os riscos listados: o aceite anterior não vale mais. */
export function applyPatch(draft: Draft, patch: Partial<Draft>): Draft {
  const changesRisk = (["useGroups", "pages", "groupIds", "destinationId"] as const).some(
    (key) => key in patch
  );
  return { ...draft, ...(changesRisk && { acceptedRisk: false }), ...patch };
}

export interface DraftError {
  field:
    | "pages"
    | "groups"
    | "name"
    | "destination"
    | "interval"
    | "start"
    | "end"
    | "discount"
    | "keywords"
    | "risk";
  message: string;
  values?: Record<string, number>;
}

const lines = (text: string) =>
  text
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
const words = (text: string) =>
  text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const isIntBetween = (text: string, min: number, max: number) => {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= min && n <= max;
};

/** Piso do intervalo em minutos, a partir do valor do servidor (nunca calculado aqui). */
export const minMinutes = (limits: MonitorLimits, destination?: SocialConnection) =>
  Math.ceil(
    (destination?.platform === "WHATSAPP_ZAPI"
      ? limits.intervalFloorSeconds.whatsapp
      : limits.intervalFloorSeconds.other) / 60
  );

/** Primeiro problema do passo (0 a 3), ou null. O servidor valida tudo de novo. */
export function validateStep(
  step: number,
  draft: Draft,
  limits: MonitorLimits,
  destination?: SocialConnection
): DraftError | null {
  if (step === 0) {
    const pages = lines(draft.pages);
    const groups = draft.useGroups ? draft.groupIds : [];
    if (pages.some((url) => !/^https:\/\/\S+$/i.test(url) || url.length > 2048)) {
      return { field: "pages", message: "https" };
    }
    if (pages.length > limits.maxScanUrls) {
      return { field: "pages", message: "tooManyPages", values: { max: limits.maxScanUrls } };
    }
    if (groups.length > limits.maxSourceGroups) {
      return { field: "groups", message: "tooManyGroups", values: { max: limits.maxSourceGroups } };
    }
    if (pages.length + groups.length === 0) {
      return { field: "pages", message: "noSource" };
    }
    const max = limits.plan.maxSourcesPerMonitor;
    if (pages.length + groups.length > max) {
      return { field: "pages", message: "tooManySources", values: { max } };
    }
  }
  if (step === 1) {
    if (!draft.name.trim()) {
      return { field: "name", message: "required" };
    }
    if (!destination) {
      return { field: "destination", message: "required" };
    }
  }
  if (step === 2) {
    const min = minMinutes(limits, destination);
    if (!isIntBetween(draft.intervalMinutes, min, 1440)) {
      return { field: "interval", message: "interval", values: { min } };
    }
    if (!isIntBetween(draft.startHour, 0, 23)) {
      return { field: "start", message: "hour" };
    }
    if (!isIntBetween(draft.endHour, 0, 23)) {
      return { field: "end", message: "hour" };
    }
  }
  if (step === 3) {
    if (!isIntBetween(draft.minDiscountPct, 0, 95)) {
      return { field: "discount", message: "discount" };
    }
    const keywords = words(draft.keywords);
    if (keywords.length > 20 || keywords.some((k) => k.length > 60)) {
      return { field: "keywords", message: "keywords" };
    }
    if (!draft.acceptedRisk) {
      return { field: "risk", message: "risk" };
    }
  }
  return null;
}

export function toBody(draft: Draft): NewMonitorBody {
  return {
    name: draft.name.trim(),
    destinationConnectionId: draft.destinationId,
    intervalSeconds: Number(draft.intervalMinutes) * 60,
    windowStartHour: Number(draft.startHour),
    windowEndHour: Number(draft.endHour),
    minDiscountPct: Number(draft.minDiscountPct),
    keywords: words(draft.keywords),
    stores: draft.stores,
    acceptedRisk: draft.acceptedRisk,
    sources: [
      ...lines(draft.pages).map((url) => ({ kind: "PAGE_SCAN" as const, url })),
      ...(draft.useGroups ? draft.groupIds : []).map((groupId) => ({
        kind: "WHATSAPP_GROUP" as const,
        groupId,
      })),
    ],
  };
}
