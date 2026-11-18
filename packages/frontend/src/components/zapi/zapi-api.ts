import axios from "axios";

import api from "@/lib/api";

import type {
  GroupProblem,
  PairingResult,
  VerifyResult,
  ZapiConnection,
  ZapiConsent,
  ZapiGroup,
  ZapiInstanceAuth,
  ZapiLimits,
} from "./zapi-types";

/** Chamadas de `/zapi/*`. Um só lugar: a tela não monta URL nem corpo por conta própria. */
export const zapiApi = {
  getConsent: () => api.get<ZapiConsent>("/zapi/consent").then((r) => r.data),
  acceptConsent: () =>
    api.post<ZapiConsent>("/zapi/consent", { acceptRisks: true }).then((r) => r.data),
  getLimits: () => api.get<ZapiLimits>("/zapi/limits").then((r) => r.data),
  pairing: (auth: ZapiInstanceAuth) =>
    api.post<PairingResult>("/zapi/instance/pairing", auth).then((r) => r.data),
  discoverGroups: (auth: ZapiInstanceAuth) =>
    api
      .post<{ botPhone: string; groups: ZapiGroup[] }>("/zapi/groups/discover", auth)
      .then((r) => r.data),
  connectGroup: (auth: ZapiInstanceAuth, input: { label: string; groupId: string }) =>
    api.post<ZapiConnection>("/zapi/connections", { ...auth, ...input }).then((r) => r.data),
  listConnections: () => api.get<ZapiConnection[]>("/zapi/connections").then((r) => r.data),
  verifyConnection: (id: string) =>
    api.post<VerifyResult>(`/zapi/connections/${id}/verify`).then((r) => r.data),
  removeConnection: (id: string) => api.delete(`/zapi/connections/${id}`).then(() => undefined),
};

/** Problemas do grupo (bot não admin, grupo aberto) que o backend manda no 422 da conexão. */
export function getGroupProblems(error: unknown): GroupProblem[] {
  if (!axios.isAxiosError<{ problems?: GroupProblem[] }>(error) || error.response?.status !== 422) {
    return [];
  }
  const problems = error.response.data?.problems;
  return Array.isArray(problems) ? problems : [];
}
