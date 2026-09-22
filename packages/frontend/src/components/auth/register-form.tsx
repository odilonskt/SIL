"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { getApiErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";

const registerSchema = z
  .object({
    name: z.string().min(2, "Nome deve ter pelo menos 2 caracteres"),
    email: z.email("Email inválido"),
    password: z
      .string()
      .min(8, "Senha deve ter pelo menos 8 caracteres")
      .regex(/[A-Z]/, "Deve conter pelo menos uma letra maiúscula")
      .regex(/[a-z]/, "Deve conter pelo menos uma letra minúscula")
      .regex(/\d/, "Deve conter pelo menos um número")
      .regex(/[!@#$%^&*]/, "Deve conter pelo menos um caractere especial"),
    confirmPassword: z.string(),
    terms: z.boolean().refine((val) => val === true, {
      message: "Você deve aceitar os termos e condições",
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Senhas não coincidem",
    path: ["confirmPassword"],
  });

type RegisterFormData = z.infer<typeof registerSchema>;

const passwordRequirements = [
  { id: "length", label: "Pelo menos 8 caracteres" },
  { id: "uppercase", label: "Pelo menos uma letra maiúscula" },
  { id: "lowercase", label: "Pelo menos uma letra minúscula" },
  { id: "number", label: "Pelo menos um número" },
  { id: "special", label: "Pelo menos um caractere especial" },
] as const;

function checkPasswordStrength(password: string): number {
  let score = 0;
  // sonarjs/null-dereference misfires on plain, non-nullable `string`
  // parameters piped through length/regex checks here.
  // eslint-disable-next-line sonarjs/null-dereference
  if (password.length >= 8) {
    score += 20;
  }
  if (/[A-Z]/.test(password)) {
    score += 20;
  }
  if (/[a-z]/.test(password)) {
    score += 20;
  }
  if (/\d/.test(password)) {
    score += 20;
  }
  if (/[!@#$%^&*]/.test(password)) {
    score += 20;
  }
  return score;
}

function getPasswordStrengthColor(score: number): string {
  if (score < 40) {
    return "bg-destructive";
  }
  if (score < 80) {
    return "bg-amber-500";
  }
  return "bg-emerald-500";
}

export function RegisterForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordScore, setPasswordScore] = useState(0);
  const { register: registerUser } = useAuth();

  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      terms: false,
    },
  });

  const password = watch("password");

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    setError("");

    try {
      await registerUser(data.name, data.email, data.password);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao cadastrar"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-4">
      <div className="absolute right-4 top-4">
        <ThemeToggleButton />
      </div>

      <Card className="w-full max-w-2xl overflow-hidden border shadow-sm">
        <div className="md:flex">
          <div className="hidden bg-primary p-10 text-primary-foreground md:flex md:w-1/2">
            <div className="flex flex-col justify-center">
              <div className="mb-8">
                <h2 className="mb-4 text-3xl font-semibold tracking-tight">
                  Comece a divulgar em minutos
                </h2>
                <p className="text-primary-foreground/80">
                  Gere links de afiliado, conecte seus canais e automatize a divulgação dos seus
                  produtos.
                </p>
              </div>

              <div className="space-y-4">
                {[
                  "Links de afiliado por marketplace",
                  "Automação de publicações",
                  "Analytics de cliques e conversões",
                  "Suas credenciais, sempre criptografadas",
                ].map((feature) => (
                  <div key={feature} className="flex items-center gap-3">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-foreground/20">
                      <Check className="h-3 w-3" />
                    </div>
                    <span>{feature}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="p-8 md:w-1/2">
            <CardHeader className="space-y-1 p-0 pb-6">
              <CardTitle className="text-2xl font-semibold tracking-tight">Criar conta</CardTitle>
              <CardDescription>Preencha os dados abaixo para começar</CardDescription>
            </CardHeader>

            <CardContent className="p-0">
              {error && (
                <Alert variant="destructive" className="mb-6">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <form
                onSubmit={(e) => {
                  void handleSubmit(onSubmit)(e);
                }}
                className="space-y-6"
                noValidate
              >
                <div className="grid gap-4">
                  <div>
                    <Label htmlFor="name" className="mb-2 block text-sm font-medium">
                      Nome completo
                    </Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="name"
                        placeholder="Seu nome"
                        className="h-12 pl-10"
                        autoComplete="name"
                        {...register("name")}
                        disabled={isLoading}
                      />
                    </div>
                    {errors.name && (
                      <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>
                    )}
                  </div>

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
                        autoComplete="new-password"
                        {...register("password", {
                          onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                            setPasswordScore(checkPasswordStrength(e.target.value)),
                        })}
                        disabled={isLoading}
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowPassword((v) => !v)}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <div className="mt-2">
                      <div className="mb-1 flex justify-between">
                        <span className="text-xs text-muted-foreground">Força da senha</span>
                        <span className="text-xs font-medium">{passwordScore}%</span>
                      </div>
                      <Progress
                        value={passwordScore}
                        className="h-2"
                        indicatorClassName={getPasswordStrengthColor(passwordScore)}
                      />
                    </div>

                    {password && (
                      <div className="mt-3 space-y-2">
                        {passwordRequirements.map((req) => {
                          let isValid = false;
                          // sonarjs/null-dereference misfires below: `password`
                          // is already narrowed non-empty by the `password &&`
                          // guard above, but the rule doesn't track that
                          // narrowing across this closure.
                          switch (req.id) {
                            case "length":
                              // eslint-disable-next-line sonarjs/null-dereference
                              isValid = password.length >= 8;
                              break;
                            case "uppercase":
                              isValid = /[A-Z]/.test(password);
                              break;
                            case "lowercase":
                              isValid = /[a-z]/.test(password);
                              break;
                            case "number":
                              isValid = /\d/.test(password);
                              break;
                            case "special":
                              isValid = /[!@#$%^&*]/.test(password);
                              break;
                          }
                          return (
                            <div key={req.id} className="flex items-center gap-2">
                              <div
                                className={cn(
                                  "h-2 w-2 rounded-full",
                                  isValid ? "bg-emerald-500" : "bg-muted-foreground/40"
                                )}
                              />
                              <span
                                className={cn(
                                  "text-xs",
                                  isValid ? "text-emerald-600" : "text-muted-foreground"
                                )}
                              >
                                {req.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {errors.password && (
                      <p className="mt-1 text-sm text-destructive">{errors.password.message}</p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="confirmPassword" className="mb-2 block text-sm font-medium">
                      Confirmar senha
                    </Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="confirmPassword"
                        type={showConfirmPassword ? "text" : "password"}
                        placeholder="••••••••"
                        className="h-12 pl-10 pr-10"
                        autoComplete="new-password"
                        {...register("confirmPassword")}
                        disabled={isLoading}
                      />
                      <button
                        type="button"
                        aria-label={showConfirmPassword ? "Ocultar senha" : "Mostrar senha"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {errors.confirmPassword && (
                      <p className="mt-1 text-sm text-destructive">
                        {errors.confirmPassword.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <Controller
                    name="terms"
                    control={control}
                    render={({ field }) => (
                      <Checkbox
                        id="terms"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={isLoading}
                      />
                    )}
                  />
                  <Label
                    htmlFor="terms"
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                  >
                    Eu concordo com os{" "}
                    <Link href="/terms" className="text-primary hover:underline">
                      termos e condições
                    </Link>{" "}
                    e a{" "}
                    <Link href="/privacy" className="text-primary hover:underline">
                      política de privacidade
                    </Link>
                  </Label>
                </div>
                {errors.terms && <p className="text-sm text-destructive">{errors.terms.message}</p>}

                <Button
                  type="submit"
                  className="h-12 w-full text-lg font-semibold"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      Criando conta...
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      Criar conta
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

                <div className="text-center">
                  <p className="text-muted-foreground">
                    Já tem uma conta?{" "}
                    <Link href="/login" className="font-semibold text-primary hover:underline">
                      Faça login
                    </Link>
                  </p>
                </div>
              </form>
            </CardContent>
          </div>
        </div>
      </Card>
    </div>
  );
}
