"use client";

import api from "@/lib/api";
import { useRouter } from "next/navigation";
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";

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
  | { requires2FA: false };

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  verifyTwoFactorLogin: (pendingToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  updateUser: (userData: Partial<User>) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    try {
      // O cookie access_token é httpOnly (por segurança contra XSS) — nunca
      // aparece em document.cookie, então não dá pra pré-checar a
      // "existência" dele no JS antes de chamar a API. O jeito certo é
      // sempre tentar /auth/me: o navegador anexa o cookie httpOnly
      // automaticamente na requisição, e um 401 já significa "sem sessão".
      const response = await api.get("/auth/me");
      setUser(response.data);
    } catch {
      // 401 é o caminho normal pra um visitante sem sessão — não é um erro
      // de verdade, não precisa logar.
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (email: string, password: string): Promise<LoginResult> => {
    setIsLoading(true);
    try {
      const response = await api.post("/auth/login", { email, password });
      if (response.data.requires2FA) {
        return { requires2FA: true, pendingToken: response.data.pendingToken };
      }
      setUser(response.data.user);
      router.push("/dashboard");
      return { requires2FA: false };
    } catch (error) {
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const verifyTwoFactorLogin = async (pendingToken: string, code: string) => {
    setIsLoading(true);
    try {
      const response = await api.post("/auth/2fa/login", { pendingToken, code });
      setUser(response.data.user);
      router.push("/dashboard");
    } catch (error) {
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
      setUser(null);
      router.push("/login");
    } catch (error) {
      throw error;
    }
  };

  const register = async (name: string, email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await api.post("/auth/register", {
        name,
        email,
        password,
      });
      setUser(response.data.user);
      router.push("/dashboard");
    } catch (error) {
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const updateUser = (userData: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...userData } : null));
  };

  const refreshUser = async () => {
    try {
      const response = await api.get("/auth/me");
      setUser(response.data);
    } catch (error) {
      console.error("Failed to refresh user:", error);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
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
