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
  contentRules?: {
    duplicateWindowHours: number;
    spreadMaxGroups: number;
    spreadWindowMinutes: number;
  };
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

/** Grupo que o número conectado enxerga, com o veredito lido no WhatsApp. */
export interface ZapiGroupItem {
  id: string;
  name: string;
  size: number;
  botIsAdmin: boolean;
  adminOnlyMessages: boolean;
  eligible: boolean;
  alreadyConnected: boolean;
  problems: GroupProblem[];
}

export interface VerifyResult {
  approved: boolean;
  adminDeclaredAt: string;
  problems: GroupProblem[];
}
