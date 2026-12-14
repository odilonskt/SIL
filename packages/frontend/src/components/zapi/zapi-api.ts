import axios from "axios";

import type { SalesPost, SalesPostStatus } from "@/components/automations/types";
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
  /** Mensagem livre para um ou mais grupos conectados. O backend aplica plano, intervalo e limite diário. */
  sendMessage: (message: string, connectionIds: string[]) =>
    api.post<{ id: string }>("/automation/posts", { message, connectionIds }).then((r) => r.data),
  /** Histórico de envios; o filtro por grupo e por situação é feito no servidor. */
  listMessages: (filters: { connectionId?: string; status?: SalesPostStatus }) =>
    api
      .get<SalesPost[]>("/automation/posts", { params: { ...filters, platform: "WHATSAPP_ZAPI" } })
      .then((r) => r.data),
};

/** Condições que o grupo não cumpre (não é admin, qualquer um fala, não achado): o 422 da conexão. */
export function getGroupProblems(error: unknown): GroupProblem[] {
  if (!axios.isAxiosError<{ problems?: GroupProblem[] }>(error) || error.response?.status !== 422) {
    return [];
  }
  const problems = error.response.data?.problems;
  return Array.isArray(problems) ? problems : [];
}
