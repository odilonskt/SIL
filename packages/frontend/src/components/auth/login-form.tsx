"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthVisualPanel } from "@/components/auth/auth-visual-panel";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/errors";

const loginSchema = z.object({
  email: z.email("Email inválido"),
  password: z.string().min(1, "Senha é obrigatória"),
  remember: z.boolean().optional(),
});

type LoginFormData = z.infer<typeof loginSchema>;

const twoFactorSchema = z.object({
  code: z.string().min(1, "Informe o código"),
});

type TwoFactorFormData = z.infer<typeof twoFactorSchema>;

export function LoginForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const { login, verifyTwoFactorLogin } = useAuth();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      remember: false,
    },
  });

  const {
    register: registerTwoFactor,
    handleSubmit: handleTwoFactorSubmit,
    formState: { errors: twoFactorErrors },
  } = useForm<TwoFactorFormData>({
    resolver: zodResolver(twoFactorSchema),
    defaultValues: { code: "" },
  });

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    setError("");

    try {
      const result = await login(data.email, data.password);
      if (result.requires2FA) {
        setPendingToken(result.pendingToken);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Credenciais inválidas"));
    } finally {
      setIsLoading(false);
    }
  };

  const onTwoFactorSubmit = async (data: TwoFactorFormData) => {
    if (!pendingToken) {
      return;
    }
    setIsLoading(true);
    setError("");

    try {
      await verifyTwoFactorLogin(pendingToken, data.code.trim());
    } catch (err) {
      setError(getApiErrorMessage(err, "Código de verificação inválido"));
    } finally {
      setIsLoading(false);
    }
  };

  if (pendingToken) {
    return (
      <div className="flex min-h-screen bg-background">
        <div className="relative flex w-full flex-col items-center justify-center p-4 lg:w-[560px] lg:flex-none lg:px-12">
          <div className="absolute right-4 top-4">
            <ThemeToggleButton />
          </div>

          <Card className="w-full max-w-md overflow-hidden border shadow-sm">
            <CardHeader className="space-y-1 pb-8 pt-10 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
                <Lock className="h-8 w-8 text-primary-foreground" />
              </div>
              <CardTitle className="text-3xl font-semibold tracking-tight">
                Verificação em duas etapas
              </CardTitle>
              <CardDescription>
                Digite o código do seu app autenticador ou um código de backup
              </CardDescription>
            </CardHeader>

            <CardContent className="pb-10">
              {error && (
                <Alert variant="destructive" className="mb-6 animate-in slide-in-from-top">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <form
                onSubmit={(e) => void handleTwoFactorSubmit(onTwoFactorSubmit)(e)}
                className="space-y-6"
                noValidate
              >
                <div>
                  <Label htmlFor="code" className="mb-2 block text-sm font-medium">
                    Código de verificação
                  </Label>
                  <Input
                    id="code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    className="h-12 text-center text-lg tracking-widest"
                    autoFocus
                    {...registerTwoFactor("code")}
                    disabled={isLoading}
                  />
                  {twoFactorErrors.code && (
                    <p className="mt-1 text-sm text-destructive">{twoFactorErrors.code.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="h-12 w-full text-lg font-semibold"
                  disabled={isLoading}
                >
                  {isLoading ? "Verificando..." : "Confirmar"}
                </Button>

                <button
                  type="button"
                  className="block w-full text-center text-sm font-medium text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setPendingToken(null);
                    setError("");
                  }}
                >
                  Voltar para o login
                </button>
              </form>
            </CardContent>
          </Card>
        </div>

        <AuthVisualPanel />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <div className="relative flex w-full flex-col items-center justify-center p-4 lg:w-[560px] lg:flex-none lg:px-12">
        <div className="absolute right-4 top-4">
          <ThemeToggleButton />
        </div>

        <Card className="w-full max-w-md overflow-hidden border shadow-sm">
          <CardHeader className="space-y-1 pb-8 pt-10 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
              <Lock className="h-8 w-8 text-primary-foreground" />
            </div>
            <CardTitle className="text-3xl font-semibold tracking-tight">
              Bem-vindo de volta
            </CardTitle>
            <CardDescription>Entre na sua conta para continuar</CardDescription>
          </CardHeader>

          <CardContent className="pb-10">
            {error && (
              <Alert variant="destructive" className="mb-6 animate-in slide-in-from-top">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-6" noValidate>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="email" className="mb-2 block text-sm font-medium">
                    Email
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="seu@email.com"
                      className="h-12 pl-10"
                      autoComplete="email"
                      {...register("email")}
                      disabled={isLoading}
                    />
                  </div>
                  {errors.email && (
                    <p className="mt-1 text-sm text-destructive">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="password" className="mb-2 block text-sm font-medium">
                    Senha
                  </Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      className="h-12 pl-10 pr-10"
                      autoComplete="current-password"
                      {...register("password")}
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="mt-1 text-sm text-destructive">{errors.password.message}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Controller
                    name="remember"
                    control={control}
                    render={({ field }) => (
                      <Checkbox
                        id="remember"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={isLoading}
                      />
                    )}
                  />
                  <Label
                    htmlFor="remember"
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                  >
                    Lembrar-me
                  </Label>
                </div>

                <Link
                  href="/forgot-password"
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Esqueceu a senha?
                </Link>
              </div>

              <Button
                type="submit"
                className="h-12 w-full text-lg font-semibold"
                disabled={isLoading}
              >
                {isLoading ? (
                  <div className="flex items-center gap-2">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Entrando...
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    Entrar
                    <ArrowRight className="h-4 w-4" />
                  </div>
                )}
              </Button>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-card px-2 text-muted-foreground">Ou continue com</span>
                </div>
              </div>

              <OAuthButtons disabled={isLoading} />
            </form>

            <div className="mt-8 text-center">
              <p className="text-muted-foreground">
                Não tem uma conta?{" "}
                <Link href="/register" className="font-semibold text-primary hover:underline">
                  Cadastre-se gratuitamente
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <AuthVisualPanel />
    </div>
  );
}
