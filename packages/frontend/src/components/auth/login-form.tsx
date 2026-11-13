"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthVisualPanel } from "@/components/auth/auth-visual-panel";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { getApiErrorStatus } from "@/lib/errors";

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
  // O callback do login social (Google/Microsoft/Meta) é um redirect, não
  // dá pra devolver JSON — ele volta pra cá com esses parâmetros em vez
  // (fix-oauth-account-takeover, AuthController.handleOAuthCallback).
  // `oauthTwoFactor` é distinto de `pendingToken`: aqui o token está num
  // cookie httpOnly que o navegador já manda sozinho, nunca em JS.
  const [oauthTwoFactor, setOauthTwoFactor] = useState(false);
  const searchParams = useSearchParams();
  const { login, verifyTwoFactorLogin } = useAuth();

  useEffect(() => {
    if (searchParams.get("requires2fa") === "1") {
      setOauthTwoFactor(true);
    }
    if (searchParams.get("error") === "oauth_unavailable") {
      // Mensagem genérica de propósito: não revela se já existe conta com
      // esse e-mail nem por que o vínculo foi recusado.
      setError("Não foi possível continuar com esse provedor. Tente entrar com e-mail e senha.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      remember: false,
    },
  });

  const twoFactorForm = useForm<TwoFactorFormData>({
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
      setError(
        getApiErrorStatus(err) === 401
          ? "Credenciais inválidas"
          : "Não foi possível entrar agora. Tente novamente em instantes."
      );
      form.resetField("password");
    } finally {
      setIsLoading(false);
    }
  };

  const onTwoFactorSubmit = async (data: TwoFactorFormData) => {
    if (!pendingToken && !oauthTwoFactor) {
      return;
    }
    setIsLoading(true);
    setError("");

    try {
      await verifyTwoFactorLogin(pendingToken ?? undefined, data.code.trim());
    } catch (err) {
      setError(
        getApiErrorStatus(err) === 401
          ? "Código de verificação inválido"
          : "Não foi possível verificar o código agora. Tente novamente em instantes."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const errorAlert = error && (
    <Alert variant="destructive" className="mb-6 animate-in slide-in-from-top">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  return (
    <AuthShell>
      <div className="flex min-h-dvh bg-background">
        <div className="flex w-full flex-col items-center justify-center px-gutter py-8 lg:w-[560px] lg:flex-none lg:px-12">
          <Card className="w-full max-w-md overflow-hidden border shadow-sm">
            {pendingToken || oauthTwoFactor ? (
              <>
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
                  {errorAlert}

                  <Form {...twoFactorForm}>
                    <form
                      onSubmit={(e) => void twoFactorForm.handleSubmit(onTwoFactorSubmit)(e)}
                      className="space-y-6"
                      noValidate
                    >
                      <FormField
                        control={twoFactorForm.control}
                        name="code"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium">
                              Código de verificação
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                placeholder="000000"
                                className="h-12 text-center text-lg tracking-widest"
                                autoFocus
                                {...field}
                                disabled={isLoading}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <Button
                        type="submit"
                        className="h-12 w-full text-lg font-semibold"
                        disabled={isLoading}
                      >
                        {isLoading ? "Verificando..." : "Confirmar"}
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        className="w-full text-sm font-medium text-muted-foreground"
                        onClick={() => {
                          setPendingToken(null);
                          setOauthTwoFactor(false);
                          setError("");
                        }}
                      >
                        Voltar para o login
                      </Button>
                    </form>
                  </Form>
                </CardContent>
              </>
            ) : (
              <>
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
                  {errorAlert}

                  <Form {...form}>
                    <form
                      onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
                      className="space-y-6"
                      noValidate
                    >
                      <div className="space-y-4">
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-sm font-medium">Email</FormLabel>
                              <div className="relative">
                                <Mail className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <FormControl>
                                  <Input
                                    type="email"
                                    placeholder="seu@email.com"
                                    className="h-12 ps-10"
                                    autoComplete="email"
                                    {...field}
                                    disabled={isLoading}
                                  />
                                </FormControl>
                              </div>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="password"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-sm font-medium">Senha</FormLabel>
                              <div className="relative">
                                <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <FormControl>
                                  <Input
                                    type={showPassword ? "text" : "password"}
                                    placeholder="••••••••"
                                    className="h-12 ps-10 pe-12"
                                    autoComplete="current-password"
                                    {...field}
                                    disabled={isLoading}
                                  />
                                </FormControl>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                                  aria-pressed={showPassword}
                                  className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                                  onClick={() => setShowPassword((v) => !v)}
                                >
                                  {showPassword ? (
                                    <EyeOff className="h-4 w-4" />
                                  ) : (
                                    <Eye className="h-4 w-4" />
                                  )}
                                </Button>
                              </div>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <FormField
                          control={form.control}
                          name="remember"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="flex min-h-6 items-center gap-2 text-sm font-medium leading-none pointer-coarse:min-h-11">
                                <FormControl>
                                  <Checkbox
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    disabled={isLoading}
                                  />
                                </FormControl>
                                Lembrar-me
                              </FormLabel>
                            </FormItem>
                          )}
                        />

                        <Link
                          href="/forgot-password"
                          className="inline-flex min-h-6 items-center text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline pointer-coarse:min-h-11"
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
                          <span className="bg-card px-2 text-muted-foreground">
                            Ou continue com
                          </span>
                        </div>
                      </div>

                      <OAuthButtons disabled={isLoading} />
                    </form>
                  </Form>

                  <div className="mt-8 text-center">
                    <p className="text-muted-foreground">
                      Não tem uma conta?{" "}
                      <Link
                        href="/register"
                        className="font-semibold text-foreground underline underline-offset-4 hover:no-underline"
                      >
                        Cadastre-se gratuitamente
                      </Link>
                    </p>
                  </div>
                </CardContent>
              </>
            )}
          </Card>
        </div>

        <AuthVisualPanel />
      </div>
    </AuthShell>
  );
}
