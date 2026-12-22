"use client";

import { createContext, ReactNode, useContext, useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import api from "@/lib/api";
import { getApiErrorStatus } from "@/lib/errors";
import { takePlanChoice } from "@/lib/plan-tier";
import { safeRedirect } from "@/lib/safe-redirect";

interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: string;
  twoFactorEnabled: boolean;
  profile?: {
    bio?: string;
    phone?: string;
    website?: string;
    imageUrl?: string;
  };
  createdAt: string;
}

type LoginResult =
  | { requires2FA: true; pendingToken: string }
  | { requires2FA: false; requiresEmailVerification?: true };

interface LoginApiResponse {
  requires2FA: boolean;
  /** Senha certa, e-mail ainda não confirmado: nenhuma sessão foi aberta (#76). */
  requiresEmailVerification?: boolean;
  pendingToken?: string;
  user?: User;
}

interface AuthUserApiResponse {
  user: User;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** `/auth/me` falhou sem ser 401 (rede, timeout, 5xx): a sessão é desconhecida, não ausente. */
  sessionCheckFailed: boolean;
  login: (email: string, password: string, next?: string) => Promise<LoginResult>;
  // pendingToken ausente: veio de um login social, cujo callback é um
  // redirect — o token viaja num cookie httpOnly que o navegador já manda
  // sozinho (api.ts tem `withCredentials: true`), nunca em JS
  // (fix-oauth-account-takeover, design.md Decisão 4).
  verifyTwoFactorLogin: (pendingToken: string | undefined, code: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    next?: string,
    ref?: string
  ) => Promise<void>;
  updateUser: (userData: Partial<User>) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_ME_PATH = "/auth/me";

export function AuthProvider({ children }: Readonly<{ children: ReactNode }>): React.JSX.Element {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false);
  const router = useRouter();

  const checkAuth = async (): Promise<void> => {
    try {
      // O cookie access_token é httpOnly (por segurança contra XSS) — nunca
      // aparece em document.cookie, então não dá pra pré-checar a
      // "existência" dele no JS antes de chamar a API. O jeito certo é
      // sempre tentar /auth/me: o navegador anexa o cookie httpOnly
      // automaticamente na requisição, e um 401 já significa "sem sessão".
      const response = await api.get<User>(AUTH_ME_PATH);
      setUser(response.data);
      setSessionCheckFailed(false);
    } catch (error) {
      // 401 é o caminho normal pra um visitante sem sessão — não é um erro
      // de verdade, não precisa logar. Qualquer outra falha (rede, 5xx) deixa
      // a sessão desconhecida: as telas oferecem "tentar novamente".
      setUser(null);
      setSessionCheckFailed(getApiErrorStatus(error) !== 401);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void checkAuth();
  }, []);

  // Vale para qualquer forma de entrar (senha, 2FA, OAuth), por isso reage ao usuário e não ao login.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      return;
    }
    const tier = takePlanChoice();
    if (tier) {
      router.replace(`/settings/billing?plan=${tier}`);
    }
  }, [userId, router]);

  const login = async (email: string, password: string, next?: string): Promise<LoginResult> => {
    setIsLoading(true);
    try {
      const response = await api.post<LoginApiResponse>("/auth/login", { email, password });
      if (response.data.requires2FA) {
        return { requires2FA: true, pendingToken: response.data.pendingToken ?? "" };
      }
      if (response.data.requiresEmailVerification) {
        return { requires2FA: false, requiresEmailVerification: true };
      }
      setUser(response.data.user ?? null);
      router.push(safeRedirect(next));
      return { requires2FA: false };
    } finally {
      setIsLoading(false);
    }
  };

  const verifyTwoFactorLogin = async (
    pendingToken: string | undefined,
    code: string
  ): Promise<void> => {
    setIsLoading(true);
    try {
      const response = await api.post<AuthUserApiResponse>("/auth/2fa/login", {
        ...(pendingToken ? { pendingToken } : {}),
        code,
      });
      setUser(response.data.user);
      router.push("/dashboard");
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    await api.post("/auth/logout");
    setUser(null);
    router.push("/login");
  };

  const register = async (
    name: string,
    email: string,
    password: string,
    next?: string,
    ref?: string
  ): Promise<void> => {
    setIsLoading(true);
    try {
      // 202 sem sessão: a conta só entra depois do link enviado ao e-mail (#76).
      await api.post("/auth/register", {
        name,
        email,
        password,
        ...(ref && { ref }),
      });
      // `next` (ex.: tela de assinatura escolhida no cadastro) segue para depois do login.
      const target = next ? safeRedirect(next) : null;
      router.push(
        target ? `/login?registered=1&next=${encodeURIComponent(target)}` : "/login?registered=1"
      );
    } finally {
      setIsLoading(false);
    }
  };

  const updateUser = (userData: Partial<User>): void => {
    setUser((prev) => (prev ? { ...prev, ...userData } : null));
  };

  const refreshUser = async (): Promise<void> => {
    try {
      const response = await api.get<User>(AUTH_ME_PATH);
      setUser(response.data);
      setSessionCheckFailed(false);
    } catch (error) {
      console.error("Failed to refresh user:", error);
      setUser(null);
      setSessionCheckFailed(getApiErrorStatus(error) !== 401);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        sessionCheckFailed,
        login,
        verifyTwoFactorLogin,
        logout,
        register,
        updateUser,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
