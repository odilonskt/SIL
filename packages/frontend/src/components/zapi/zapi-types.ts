/** Formas das respostas de `/zapi/*` (backend: `modules/zapi`, docs/ZAPI_WHATSAPP_GRUPOS.md). */

export interface ZapiChannelAuth {
  channelId: string;
  secretKey: string;
}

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
  adminDeclaredAt: string;
  problems: GroupProblem[];
}
