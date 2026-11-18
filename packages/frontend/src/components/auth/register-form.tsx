"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import type { PlanTier } from "@/components/settings/types";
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
import { useReferralRef } from "@/lib/referral";
import { cn } from "@/lib/utils";

import {
  checkPasswordStrength,
  getPasswordStrengthColor,
  getPasswordStrengthLabel,
  passwordRequirements,
} from "./password-strength";
import { PasswordToggle } from "./password-toggle";
import { buildRegisterSchema, type RegisterFormData } from "./register-schema";

/** `plan` já validado no servidor (parsePlanTier); leva o usuário à tela de assinatura, onde o preço vem do backend. */
export function RegisterForm({ plan }: Readonly<{ plan?: PlanTier | null }> = {}) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const { register: registerUser } = useAuth();
  const t = useTranslations("Referrals");
  const ta = useTranslations("Auth");
  const { ref, isValid: refIsValid, clear } = useReferralRef();

  const form = useForm<RegisterFormData>({
    resolver: zodResolver(
      buildRegisterSchema({
        nameMin: ta("register.nameMin"),
        emailInvalid: ta("common.emailInvalid"),
        passwordMin: ta("register.passwordMin"),
        mustUppercase: ta("register.mustUppercase"),
        mustLowercase: ta("register.mustLowercase"),
        mustNumber: ta("register.mustNumber"),
        mustSpecial: ta("register.mustSpecial"),
        termsRequired: ta("register.termsRequired"),
        mismatch: ta("register.mismatch"),
      })
    ),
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
  const strengthKeys = {
    Fraca: "strengthWeak",
    Média: "strengthMedium",
    Forte: "strengthStrong",
  } as const;
  const passwordLevel = ta(
    `register.${strengthKeys[getPasswordStrengthLabel(passwordScore) as keyof typeof strengthKeys]}`
  );

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    setError("");

    try {
      await registerUser(
        data.name,
        data.email,
        data.password,
        plan ? `/settings/billing?plan=${plan}` : undefined,
        ref ?? undefined
      );
      clear();
    } catch (err) {
      setError(getApiErrorMessage(err, ta("register.failed")));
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
                    {ta("register.panelTitle")}
                  </h2>
                  <p className="text-primary-foreground/80">{ta("register.panelText")}</p>
                </div>

                <div className="space-y-4">
                  {(["feature1", "feature2", "feature3", "feature4"] as const)
                    .map((key) => ta(`register.${key}`))
                    .map((feature) => (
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
                <CardTitle className="text-2xl font-semibold tracking-tight">
                  {ta("register.title")}
                </CardTitle>
                <CardDescription>{ta("register.subtitle")}</CardDescription>
              </CardHeader>

              <CardContent className="p-0">
                {refIsValid && (
                  <p role="status" className="mb-6 text-sm text-muted-foreground">
                    {t("applied")}
                  </p>
                )}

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
                            <FormLabel className="text-sm font-medium">
                              {ta("register.name")}
                            </FormLabel>
                            <div className="relative">
                              <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                              <FormControl>
                                <Input
                                  placeholder={ta("register.namePlaceholder")}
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
                            <FormLabel className="text-sm font-medium">
                              {ta("common.email")}
                            </FormLabel>
                            <div className="relative">
                              <Mail className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                              <FormControl>
                                <Input
                                  type="email"
                                  placeholder={ta("common.emailPlaceholder")}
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
                              {ta("common.password")}
                            </FormLabel>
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
                                showLabel={ta("common.showPassword")}
                                hideLabel={ta("common.hidePassword")}
                              />
                            </div>

                            <div>
                              <div className="mb-2 flex justify-between">
                                <span className="text-xs text-muted-foreground">
                                  {ta("register.strength")}
                                </span>
                                <span className="text-xs font-medium">
                                  <span>{passwordLevel}</span> ({passwordScore}%)
                                </span>
                              </div>
                              <Progress
                                value={passwordScore}
                                aria-label={ta("register.strength")}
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
                                          isValid ? "bg-success" : "bg-muted-foreground/40"
                                        )}
                                      />
                                      <span
                                        className={cn(
                                          "text-xs",
                                          isValid ? "text-success" : "text-muted-foreground"
                                        )}
                                      >
                                        {ta(
                                          `register.req${req.id[0].toUpperCase()}${req.id.slice(1)}`
                                        )}
                                        <span className="sr-only">
                                          {` ${isValid ? ta("register.met") : ta("register.pending")}`}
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
                            <FormLabel className="text-sm font-medium">
                              {ta("register.confirmPassword")}
                            </FormLabel>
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
                                showLabel={ta("register.showConfirm")}
                                hideLabel={ta("register.hideConfirm")}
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
                              {ta("register.termsPrefix")}{" "}
                              <Link
                                href="/terms"
                                className="text-foreground underline underline-offset-4 hover:no-underline"
                              >
                                {ta("register.termsLink")}
                              </Link>{" "}
                              {ta("register.termsAnd")}{" "}
                              <Link
                                href="/privacy"
                                className="text-foreground underline underline-offset-4 hover:no-underline"
                              >
                                {ta("register.privacyLink")}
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
                          {ta("register.submitting")}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          {ta("register.submit")}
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
                          {ta("common.orContinue")}
                        </span>
                      </div>
                    </div>

                    <OAuthButtons disabled={isLoading} />

                    <div className="text-center">
                      <p className="text-muted-foreground">
                        {ta("register.haveAccount")}{" "}
                        <Link
                          href="/login"
                          className="font-semibold text-foreground underline underline-offset-4 hover:no-underline"
                        >
                          {ta("register.signIn")}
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
