"use client";

import { useEffect, useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { AuthBrand } from "@/components/brand/auth-brand";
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
  const tNav = useTranslations("Nav");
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
    if (searchParams.get("link") === "1") {
      setNotice(t("login.linkNotice"));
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
    <Alert className="animate-in slide-in-from-top" role="status">
      <AlertDescription>{notice}</AlertDescription>
    </Alert>
  );

  const errorAlert = error && (
    <Alert variant="destructive" className="animate-in slide-in-from-top">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  const linkClass =
    "font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm";

  return (
    <AuthShell hideBrand>
      <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-gutter py-16">
        <Link
          href="/"
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <AuthBrand label={tNav("brand")} tagline={tNav("brandTagline")} />
        </Link>

        <Card className="w-full max-w-sm">
          {pendingToken || oauthTwoFactor ? (
            <>
              <CardHeader className="text-center">
                <CardTitle as="h1" className="text-2xl">
                  {t("twoFactor.title")}
                </CardTitle>
                <CardDescription>{t("twoFactor.description")}</CardDescription>
              </CardHeader>

              <CardContent className="grid gap-4">
                {noticeAlert}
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
                          <FormLabel>{t("twoFactor.codeLabel")}</FormLabel>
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
                      {isLoading ? t("twoFactor.confirming") : t("twoFactor.confirm")}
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
                      {t("twoFactor.back")}
                    </Button>
                  </form>
                </Form>
              </CardContent>
            </>
          ) : (
            <>
              <CardHeader className="text-center">
                <CardTitle as="h1" className="text-2xl">
                  {t("login.submit")}
                </CardTitle>
                <CardDescription>{t("login.subtitle")}</CardDescription>
              </CardHeader>

              <CardContent className="grid gap-6">
                {noticeAlert}
                {errorAlert}

                <OAuthButtons layout="stacked" disabled={isLoading} />

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>{t("login.orEmail")}</span>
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
                          <FormLabel>{t("common.email")}</FormLabel>
                          <FormControl>
                            <Input
                              type="email"
                              placeholder={t("common.emailPlaceholder")}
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
                            <FormLabel>{t("common.password")}</FormLabel>
                            <Link
                              href="/forgot-password"
                              className={`${linkClass} inline-flex min-h-6 items-center text-sm pointer-coarse:min-h-11`}
                            >
                              {t("login.forgot")}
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
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={
                                showPassword ? t("common.hidePassword") : t("common.showPassword")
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
                            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
                          />
                          {t("login.submitting")}
                        </span>
                      ) : (
                        t("login.submit")
                      )}
                    </Button>
                  </form>
                </Form>
              </CardContent>

              <CardFooter className="justify-center text-sm">
                <p className="text-muted-foreground">
                  {t("login.noAccount")}{" "}
                  <Link href="/register" className={linkClass}>
                    {t("login.signUp")}
                  </Link>
                </p>
              </CardFooter>
            </>
          )}
        </Card>
      </div>
    </AuthShell>
  );
}
