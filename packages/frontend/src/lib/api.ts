import axios, { type AxiosError } from "axios";

import type { Marketplace } from "@/components/affiliate-links/types";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export type OAuthProvider = "google" | "microsoft" | "meta";

/** URL do fluxo OAuth (redirect completo, não uma chamada via axios). */
export function getOAuthUrl(provider: OAuthProvider): string {
  return `${API_BASE_URL}/api/v1/auth/${provider}`;
}

/**
 * `UserProfile.imageUrl` guarda um caminho relativo (`/uploads/avatars/..`)
 * desde que o avatar passou a ser um upload de verdade — precisa da origem
 * da API na frente pra virar uma URL que o navegador consiga carregar.
 */
export function getAvatarUrl(imageUrl: string | null | undefined): string | undefined {
  if (!imageUrl) {
    return undefined;
  }

  return imageUrl.startsWith("http") ? imageUrl : `${API_BASE_URL}${imageUrl}`;
}

/**
 * Um 401 em /auth/me é o sinal normal de "visitante sem sessão" — todo mount
 * do AuthProvider chama essa rota, inclusive em páginas públicas (home,
 * /login, /register, /terms...). Redirecionar nesse caso expulsaria
 * qualquer visitante anônimo dessas páginas na hora. Só um 401 de qualquer
 * outra rota indica uma sessão que era válida e expirou de fato.
 */
export function shouldRedirectToLogin(error: {
  response?: { status?: number };
  config?: { url?: string };
}): boolean {
  const isAuthCheck = error.config?.url?.includes("/auth/me") ?? false;
  return error.response?.status === 401 && !isAuthCheck;
}

const api = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  withCredentials: true,
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (shouldRedirectToLogin(error) && typeof window !== "undefined") {
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;

export type CouponKind = "PERCENT" | "FIXED" | "FREE_SHIPPING";
export type CouponStatus = "ACTIVE" | "PAUSED";

/** Item de GET /coupons (só cupons ativos e dentro da validade). */
export interface Coupon {
  id: string;
  marketplace: Marketplace;
  code: string;
  title: string;
  kind: CouponKind;
  value: number | null;
  minOrderValue: number | null;
  terms: string | null;
  startsAt: string;
  expiresAt: string;
}

/** Linha completa de /admin/coupons. */
export interface AdminCoupon extends Coupon {
  targetUrl: string;
  status: CouponStatus;
  createdAt: string;
  updatedAt: string;
}

/** Corpo de POST/PATCH /admin/coupons; o servidor valida tudo de novo. */
export interface AdminCouponInput {
  marketplace: Marketplace;
  code: string;
  title: string;
  kind: CouponKind;
  value?: number;
  minOrderValue?: number;
  terms?: string;
  targetUrl: string;
  startsAt: string;
  expiresAt: string;
  status: CouponStatus;
}

/** Resposta de POST /coupons/:id/share (link de afiliado do usuário). */
export interface SharedCouponLink {
  id: string;
  marketplace: Marketplace;
  generatedUrl: string;
  shortUrl: string;
}

export interface CouponClicks {
  couponId: string;
  clickCount: number;
}

export interface MyReferral {
  code: string;
  link: string;
  signups: number;
  conversions: number;
}

export const listCoupons = async (params: { marketplace?: Marketplace; limit?: number } = {}) =>
  (await api.get<Coupon[]>("/coupons", { params })).data;

export const shareCoupon = async (id: string) =>
  (await api.post<SharedCouponLink>(`/coupons/${id}/share`)).data;

export const getCouponClicks = async () =>
  (await api.get<CouponClicks[]>("/analytics/coupons")).data;

export const listAdminCoupons = async () =>
  (await api.get<AdminCoupon[]>("/admin/coupons")).data;

export const createAdminCoupon = async (input: AdminCouponInput) =>
  (await api.post<AdminCoupon>("/admin/coupons", input)).data;

export const updateAdminCoupon = async (id: string, input: Partial<AdminCouponInput>) =>
  (await api.patch<AdminCoupon>(`/admin/coupons/${id}`, input)).data;

export const deleteAdminCoupon = async (id: string) => {
  await api.delete(`/admin/coupons/${id}`);
};

export const getMyReferral = async () => (await api.get<MyReferral>("/referrals/me")).data;

export const validateReferral = async (code: string) =>
  (await api.get<{ valid: boolean }>("/referrals/validate", { params: { code } })).data.valid;
