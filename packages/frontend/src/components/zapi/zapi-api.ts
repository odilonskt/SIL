import axios from "axios";

import api from "@/lib/api";

import type {
  GroupProblem,
  PairingResult,
  VerifyResult,
  ZapiConnection,
  ZapiConsent,
  ZapiGroupItem,
  ZapiLimits,
} from "./zapi-types";

/** Grupo a conectar: o backend confere no WhatsApp se o número é admin e se só admins enviam. */
export interface GroupInput {
  label: string;
  groupId: string;
}

/** Chamadas de `/zapi/*`. Um só lugar: a tela não monta URL nem corpo por conta própria. */
export const zapiApi = {
  getConsent: () => api.get<ZapiConsent>("/zapi/consent").then((r) => r.data),
  acceptConsent: () =>
    api.post<ZapiConsent>("/zapi/consent", { acceptRisks: true }).then((r) => r.data),
  getLimits: () => api.get<ZapiLimits>("/zapi/limits").then((r) => r.data),
  pairing: () => api.post<PairingResult>("/zapi/instance/pairing").then((r) => r.data),
  connectGroup: (input: GroupInput) =>
    api.post<ZapiConnection>("/zapi/connections", input).then((r) => r.data),
  listGroups: () => api.get<ZapiGroupItem[]>("/zapi/groups").then((r) => r.data),
  listConnections: () => api.get<ZapiConnection[]>("/zapi/connections").then((r) => r.data),
  verifyConnection: (id: string) =>
    api.post<VerifyResult>(`/zapi/connections/${id}/verify`).then((r) => r.data),
  removeConnection: (id: string) => api.delete(`/zapi/connections/${id}`).then(() => undefined),
};

/** Segundos até poder verificar de novo, quando o servidor recusou com 429 (intervalo entre verificações). */
export function getRetryAfterSeconds(error: unknown): number | null {
  if (
    !axios.isAxiosError<{ retryAfterSeconds?: number }>(error) ||
    error.response?.status !== 429
  ) {
    return null;
  }
  const seconds = error.response.data?.retryAfterSeconds;
  return typeof seconds === "number" && seconds > 0 ? seconds : null;
}

/** Condições que o grupo não cumpre (não é admin, qualquer um fala, não achado): o 422 da conexão. */
export function getGroupProblems(error: unknown): GroupProblem[] {
  if (!axios.isAxiosError<{ problems?: GroupProblem[] }>(error) || error.response?.status !== 422) {
    return [];
  }
  const problems = error.response.data?.problems;
  return Array.isArray(problems) ? problems : [];
}
