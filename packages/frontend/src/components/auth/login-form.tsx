"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { PasswordToggle } from "@/components/auth/password-toggle";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Separator } from "@/components/ui/separator";
import { getApiErrorStatus } from "@/lib/errors";
import { cn } from "@/lib/utils";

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
  const tNav = useTranslations("Nav");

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
      // Os campos ficam desabilitados durante o envio e o foco cai no body:
      // devolve o foco ao campo que o usuário precisa corrigir.
      setTimeout(() => form.setFocus("password"), 0);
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
      setTimeout(() => twoFactorForm.setFocus("code"), 0);
    }
  };

  const errorAlert = error && (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  const linkClass =
    "inline-flex min-h-6 items-center rounded-sm font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 pointer-coarse:min-h-11";

  // Links dentro de texto corrido: sem min-h (quebrariam a linha), mas com anel de foco visível.
  const legalLinkClass =
    "rounded-sm underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

  return (
    <AuthShell hideBrand>
      <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-gutter py-16">
        <Link
          href="/"
          className="rounded-md font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <BrandLogo label={tNav("brand")} />
        </Link>

        <Card className="w-full max-w-sm">
          {pendingToken || oauthTwoFactor ? (
            <>
              <CardHeader className="text-center">
                <CardTitle as="h1" className="text-2xl">
                  Verificação em duas etapas
                </CardTitle>
                <CardDescription>
                  Digite o código do seu app autenticador ou um código de backup
                </CardDescription>
              </CardHeader>

              <CardContent className="grid gap-4">
                {errorAlert}

                <Form {...twoFactorForm}>
                  <form
                    onSubmit={(e) => void twoFactorForm.handleSubmit(onTwoFactorSubmit)(e)}
                    className="grid gap-4"
                    noValidate
                  >
                    <FormField
                      control={twoFactorForm.control}
                      name="code"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Código de verificação</FormLabel>
                          <FormControl>
                            <Input
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              placeholder="000000"
                              className="text-center tracking-widest"
                              autoFocus
                              {...field}
                              disabled={isLoading}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <Button type="submit" className="w-full" disabled={isLoading}>
                      {isLoading ? "Verificando..." : "Confirmar"}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full text-muted-foreground"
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
              <CardHeader className="text-center">
                <CardTitle as="h1" className="text-2xl">
                  Entrar
                </CardTitle>
                <CardDescription>Use sua conta para continuar</CardDescription>
              </CardHeader>

              <CardContent className="grid gap-6">
                {errorAlert}

                <OAuthButtons layout="stacked" disabled={isLoading} />

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>ou continue com e-mail</span>
                  <Separator className="flex-1" />
                </div>

                <Form {...form}>
                  <form
                    onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
                    className="grid gap-5"
                    noValidate
                  >
                    <FormField
                      control={form.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Email</FormLabel>
                          <FormControl>
                            <Input
                              type="email"
                              placeholder="seu@email.com"
                              autoComplete="email"
                              autoCapitalize="none"
                              spellCheck={false}
                              {...field}
                              disabled={isLoading}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="password"
                      render={({ field }) => (
                        <FormItem>
                          <div className="flex items-center justify-between gap-2">
                            <FormLabel>Senha</FormLabel>
                            <Link
                              href="/forgot-password"
                              className={cn(linkClass, "min-h-0 text-sm pointer-coarse:min-h-11")}
                            >
                              Esqueceu a senha?
                            </Link>
                          </div>
                          <div className="relative">
                            <FormControl>
                              <Input
                                type={showPassword ? "text" : "password"}
                                className="pe-12"
                                autoComplete="current-password"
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
                          <FormMessage />
                        </FormItem>
                      )}
                    />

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

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={isLoading}
                      aria-busy={isLoading}
                    >
                      {isLoading ? (
                        <span className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 animate-spin motion-reduce:animate-none rounded-full border-2 border-current border-t-transparent"
                          />
                          Entrando...
                        </span>
                      ) : (
                        "Entrar"
                      )}
                    </Button>
                  </form>
                </Form>
              </CardContent>

              <CardFooter className="flex-col gap-4 text-center text-sm">
                <p className="text-muted-foreground">
                  Não tem uma conta?{" "}
                  <Link href="/register" className={linkClass}>
                    Criar conta
                  </Link>
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Ao entrar, você concorda com os{" "}
                  <Link href="/terms" className={legalLinkClass}>
                    Termos de uso
                  </Link>{" "}
                  e a{" "}
                  <Link href="/privacy" className={legalLinkClass}>
                    Política de privacidade
                  </Link>
                  .
                </p>
              </CardFooter>
            </>
          )}
        </Card>
      </div>
    </AuthShell>
  );
}
