import axios from "axios";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export type OAuthProvider = "google" | "microsoft" | "meta";

/** URL do fluxo OAuth (redirect completo, não uma chamada via axios). */
export function getOAuthUrl(provider: OAuthProvider): string {
  return `${API_BASE_URL}/api/v1/auth/${provider}`;
}

const api = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  withCredentials: true,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Handle unauthorized - redirect to login
      if (typeof window !== "undefined") {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default api;
