/** Formas das respostas de `/zapi/*` (backend: `modules/zapi`, docs/ZAPI_WHATSAPP_GRUPOS.md). */

export interface ZapiConsent {
  accepted: boolean;
  acceptedAt: string | null;
}

export interface ZapiLimits {
  dailyLimitByPlan: number;
  hourlyLimitPerChannel: number;
  minGapSeconds: number;
  gapJitterSeconds: number;
  quietHours: { startHour: number; endHour: number; timeZone: string };
  warmup: { days: number; dailyLimit: number };
  /** Regra de texto repetido (anti-banimento); ausente em servidor antigo. */
  contentRules?: { duplicateWindowHours: number; spreadMaxGroups: number; spreadWindowMinutes: number };
}

export type PairingResult =
  { connected: true; botPhone: string } | { connected: false; qrCode: string };

export interface ZapiConnection {
  id: string;
  label: string;
  isActive: boolean;
  createdAt: string;
}

export interface GroupProblem {
  code: string;
  message: string;
}

export interface VerifyResult {
  approved: boolean;
  checkedAt: string;
  problems: GroupProblem[];
}

/** Grupo do número conectado; `problems` vazio = pode ser conectado (GET /zapi/groups). */
export interface ZapiGroup {
  groupId: string;
  subject: string;
  problems: GroupProblem[];
}

export interface ZapiGroupList {
  groups: ZapiGroup[];
  truncated: boolean;
}
