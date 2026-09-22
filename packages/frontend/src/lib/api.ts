import axios, { type AxiosError } from "axios";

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
  // eslint-disable-next-line sonarjs/null-dereference -- guarded above; sonarjs false positive.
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
