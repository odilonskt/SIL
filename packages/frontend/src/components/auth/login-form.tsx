"use client";

import { useEffect, useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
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

const buildLoginSchema = (m: { emailInvalid: string; passwordRequired: string }) =>
  z.object({
    email: z.email(m.emailInvalid),
    password: z.string().min(1, m.passwordRequired),
    remember: z.boolean().optional(),
  });

type LoginFormData = z.infer<ReturnType<typeof buildLoginSchema>>;

const buildTwoFactorSchema = (codeRequired: string) =>
  z.object({
    code: z.string().min(1, codeRequired),
  });

type TwoFactorFormData = z.infer<ReturnType<typeof buildTwoFactorSchema>>;

export function LoginForm() {
  const t = useTranslations("Auth");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  // O callback do login social (Google) é um redirect, não
  // dá pra devolver JSON — ele volta pra cá com esses parâmetros em vez
  // (fix-oauth-account-takeover, AuthController.handleOAuthCallback).
  // `oauthTwoFactor` é distinto de `pendingToken`: aqui o token está num
  // cookie httpOnly que o navegador já manda sozinho, nunca em JS.
  const [oauthTwoFactor, setOauthTwoFactor] = useState(false);
  // Aviso (não erro): cadastro feito, ou senha certa com e-mail ainda sem confirmar (#76).
  const [notice, setNotice] = useState("");
  const searchParams = useSearchParams();
  const { login, verifyTwoFactorLogin } = useAuth();

  useEffect(() => {
    if (searchParams.get("requires2fa") === "1") {
      setOauthTwoFactor(true);
    }
    if (searchParams.get("registered") === "1") {
      setNotice(t("login.registeredNotice"));
    }
    if (searchParams.get("verify") === "1") {
      setNotice(t("login.verifyNotice"));
    }
    if (searchParams.get("error") === "oauth_unavailable") {
      // Mensagem genérica de propósito: não revela se já existe conta com
      // esse e-mail nem por que o vínculo foi recusado.
      setError(t("login.oauthUnavailable"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loginSchema = useMemo(
    () =>
      buildLoginSchema({
        emailInvalid: t("common.emailInvalid"),
        passwordRequired: t("login.passwordRequired"),
      }),
    [t]
  );
  const twoFactorSchema = useMemo(() => buildTwoFactorSchema(t("twoFactor.codeRequired")), [t]);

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
    setNotice("");

    try {
      const next = searchParams.get("next");
      const result = next
        ? await login(data.email, data.password, next)
        : await login(data.email, data.password);
      if (result.requires2FA) {
        setPendingToken(result.pendingToken);
      } else if (result.requiresEmailVerification) {
        setNotice(t("login.verifyNotice"));
      }
    } catch (err) {
      setError(getApiErrorStatus(err) === 401 ? t("login.invalidCredentials") : t("login.failed"));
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
      setError(getApiErrorStatus(err) === 401 ? t("twoFactor.invalidCode") : t("twoFactor.failed"));
    } finally {
      setIsLoading(false);
    }
  };

  const noticeAlert = notice && (
    <Alert className="mb-6 animate-in slide-in-from-top" role="status">
      <AlertDescription>{notice}</AlertDescription>
    </Alert>
  );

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
                  <CardTitle as="h1" className="text-3xl font-semibold tracking-tight">
                    {t("twoFactor.title")}
                  </CardTitle>
                  <CardDescription>{t("twoFactor.description")}</CardDescription>
                </CardHeader>

                <CardContent className="pb-10">
                  {noticeAlert}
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
                              {t("twoFactor.codeLabel")}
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
                        {isLoading ? t("twoFactor.confirming") : t("twoFactor.confirm")}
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
                        {t("twoFactor.back")}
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
                  <CardTitle as="h1" className="text-3xl font-semibold tracking-tight">
                    {t("login.title")}
                  </CardTitle>
                  <CardDescription>{t("login.subtitle")}</CardDescription>
                </CardHeader>

                <CardContent className="pb-10">
                  {noticeAlert}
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
                              <FormLabel className="text-sm font-medium">
                                {t("common.email")}
                              </FormLabel>
                              <div className="relative">
                                <Mail className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <FormControl>
                                  <Input
                                    type="email"
                                    placeholder={t("common.emailPlaceholder")}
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
                              <FormLabel className="text-sm font-medium">
                                {t("common.password")}
                              </FormLabel>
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
                                  aria-label={
                                    showPassword
                                      ? t("common.hidePassword")
                                      : t("common.showPassword")
                                  }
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
                                {t("login.remember")}
                              </FormLabel>
                            </FormItem>
                          )}
                        />

                        <Link
                          href="/forgot-password"
                          className="inline-flex min-h-6 items-center text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline pointer-coarse:min-h-11"
                        >
                          {t("login.forgot")}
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
                            {t("login.submitting")}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            {t("login.submit")}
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
                            {t("common.orContinue")}
                          </span>
                        </div>
                      </div>

                      <OAuthButtons disabled={isLoading} />
                    </form>
                  </Form>

                  <div className="mt-8 text-center">
                    <p className="text-muted-foreground">
                      {t("login.noAccount")}{" "}
                      <Link
                        href="/register"
                        className="font-semibold text-foreground underline underline-offset-4 hover:no-underline"
                      >
                        {t("login.signUp")}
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
