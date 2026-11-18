/** Formas das respostas de `/zapi/*` (backend: `modules/zapi`, docs/ZAPI_WHATSAPP_GRUPOS.md). */

export interface ZapiInstanceAuth {
  instanceId: string;
  token: string;
  clientToken: string;
}

export interface ZapiConsent {
  accepted: boolean;
  acceptedAt: string | null;
}

export interface ZapiLimits {
  dailyLimitByPlan: number;
  hourlyLimitPerInstance: number;
  minGapSeconds: number;
  gapJitterSeconds: number;
  quietHours: { startHour: number; endHour: number; timeZone: string };
  warmup: { days: number; dailyLimit: number };
}

export type PairingResult =
  | { connected: true; botPhone: string }
  | { connected: false; qrCode: string }
  | { connected: false; passkeyRequired: true };

export interface ZapiGroup {
  phone: string;
  name: string;
}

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
  problems: GroupProblem[];
}
