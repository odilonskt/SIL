"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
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

function getPasswordStrengthLabel(score: number): string {
  if (score < 40) {
    return "Fraca";
  }
  if (score < 80) {
    return "Média";
  }
  return "Forte";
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

function PasswordToggle({
  shown,
  onToggle,
  showLabel,
  hideLabel,
}: Readonly<{ shown: boolean; onToggle: () => void; showLabel: string; hideLabel: string }>) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={shown ? hideLabel : showLabel}
      aria-pressed={shown}
      className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground"
      onClick={onToggle}
    >
      {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </Button>
  );
}

export function RegisterForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const { register: registerUser } = useAuth();

  const form = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      terms: false,
    },
  });

  const password = form.watch("password");
  const passwordScore = checkPasswordStrength(password);
  const passwordLevel = getPasswordStrengthLabel(passwordScore);

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    setError("");

    try {
      await registerUser(data.name, data.email, data.password);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao cadastrar"));
      form.resetField("password");
      form.resetField("confirmPassword");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="flex min-h-dvh items-center justify-center bg-background px-gutter py-8">
        <Card className="w-full max-w-2xl overflow-hidden border shadow-sm">
          <div className="md:flex">
            <div className="hidden bg-primary p-card text-primary-foreground md:flex md:w-1/2">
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
                    <div key={feature} className="flex items-center gap-4">
                      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-foreground/20">
                        <Check className="h-3 w-3" />
                      </div>
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-card md:w-1/2">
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

                <Form {...form}>
                  <form
                    onSubmit={(e) => {
                      void form.handleSubmit(onSubmit)(e);
                    }}
                    className="space-y-6"
                    noValidate
                  >
                    <div className="grid gap-4">
                      <FormField
                        control={form.control}
                        name="name"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium">Nome completo</FormLabel>
                            <div className="relative">
                              <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                              <FormControl>
                                <Input
                                  placeholder="Seu nome"
                                  className="h-12 ps-10"
                                  autoComplete="name"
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
                                  autoComplete="new-password"
                                  {...field}
                                  disabled={isLoading}
                                />
                              </FormControl>
                              <PasswordToggle
                                shown={showPassword}
                                onToggle={() => setShowPassword((v) => !v)}
                                showLabel="Mostrar senha"
                                hideLabel="Ocultar senha"
                              />
                            </div>

                            <div>
                              <div className="mb-2 flex justify-between">
                                <span className="text-xs text-muted-foreground">
                                  Força da senha
                                </span>
                                <span className="text-xs font-medium">
                                  <span>{passwordLevel}</span> ({passwordScore}%)
                                </span>
                              </div>
                              <Progress
                                value={passwordScore}
                                aria-label="Força da senha"
                                aria-valuetext={`${passwordLevel}, ${passwordScore}%`}
                                className="h-2"
                                indicatorClassName={getPasswordStrengthColor(passwordScore)}
                              />
                            </div>

                            {password && (
                              <ul className="space-y-2">
                                {passwordRequirements.map((req) => {
                                  let isValid = false;
                                  // sonarjs/null-dereference misfires below: `password`
                                  // is already narrowed non-empty by the `password &&`
                                  // guard above, but the rule doesn't track that
                                  // narrowing across this closure.
                                  switch (req.id) {
                                    case "length":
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
                                    <li key={req.id} className="flex items-center gap-2">
                                      <div
                                        aria-hidden="true"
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
                                        <span className="sr-only">
                                          {isValid ? " (atendido)" : " (pendente)"}
                                        </span>
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}

                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="confirmPassword"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-medium">Confirmar senha</FormLabel>
                            <div className="relative">
                              <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                              <FormControl>
                                <Input
                                  type={showConfirmPassword ? "text" : "password"}
                                  placeholder="••••••••"
                                  className="h-12 ps-10 pe-12"
                                  autoComplete="new-password"
                                  {...field}
                                  disabled={isLoading}
                                />
                              </FormControl>
                              <PasswordToggle
                                shown={showConfirmPassword}
                                onToggle={() => setShowConfirmPassword((v) => !v)}
                                showLabel="Mostrar confirmação da senha"
                                hideLabel="Ocultar confirmação da senha"
                              />
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="terms"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex min-h-6 items-center gap-2 text-sm font-medium leading-snug pointer-coarse:min-h-11">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                disabled={isLoading}
                              />
                            </FormControl>
                            <span>
                              Eu concordo com os{" "}
                              <Link href="/terms" className="text-primary hover:underline">
                                termos e condições
                              </Link>{" "}
                              e a{" "}
                              <Link href="/privacy" className="text-primary hover:underline">
                                política de privacidade
                              </Link>
                            </span>
                          </FormLabel>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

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
                </Form>
              </CardContent>
            </div>
          </div>
        </Card>
      </div>
    </AuthShell>
  );
}
