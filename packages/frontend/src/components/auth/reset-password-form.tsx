"use client";

import { useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";

interface ResetPasswordMessages {
  mismatch: string;
  passwordMin: string;
  mustUppercase: string;
  mustLowercase: string;
  mustNumber: string;
  mustSpecial: string;
}

const buildResetPasswordSchema = (m: ResetPasswordMessages) =>
  z
    .object({
      password: z
        .string()
        .min(8, m.passwordMin)
        .regex(/[A-Z]/, m.mustUppercase)
        .regex(/[a-z]/, m.mustLowercase)
        .regex(/\d/, m.mustNumber)
        .regex(/[!@#$%^&*]/, m.mustSpecial),
      confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: m.mismatch,
      path: ["confirmPassword"],
    });

type ResetPasswordFormData = { password: string; confirmPassword: string };

function checkPasswordStrength(password: string): number {
  if (!password) {
    return 0;
  }
  let score = 0;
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
    return "bg-warning";
  }
  return "bg-success";
}

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordScore, setPasswordScore] = useState(0);

  const t = useTranslations("Forms");
  const ta = useTranslations("Auth");
  const schema = useMemo(
    () =>
      buildResetPasswordSchema({
        mismatch: t("passwordMismatch"),
        passwordMin: ta("register.passwordMin"),
        mustUppercase: ta("register.mustUppercase"),
        mustLowercase: ta("register.mustLowercase"),
        mustNumber: ta("register.mustNumber"),
        mustSpecial: ta("register.mustSpecial"),
      }),
    [t, ta]
  );

  const form = useForm<ResetPasswordFormData>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = async (data: ResetPasswordFormData): Promise<void> => {
    if (!token) {
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      await api.post("/auth/reset-password", { token, password: data.password });
      setSuccess(true);
    } catch (err) {
      setError(getApiErrorMessage(err, ta("reset.failed")));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="absolute right-4 top-4">
        <ThemeToggleButton />
      </div>

      <Card className="w-full max-w-md overflow-hidden border shadow-sm">
        <CardHeader className="space-y-1 pb-8 pt-10 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
            {success ? (
              <CheckCircle2 className="h-8 w-8 text-primary-foreground" />
            ) : (
              <Lock className="h-8 w-8 text-primary-foreground" />
            )}
          </div>
          <CardTitle as="h1" className="text-3xl font-semibold tracking-tight">
            {success ? ta("reset.titleDone") : ta("reset.title")}
          </CardTitle>
          <CardDescription>{success ? ta("reset.doneText") : ta("reset.prompt")}</CardDescription>
        </CardHeader>

        <CardContent className="pb-10">{renderContent()}</CardContent>
      </Card>
    </div>
  );

  function renderInvalidToken(): React.JSX.Element {
    return (
      <div className="space-y-6 text-center">
        <Alert variant="destructive">
          <AlertDescription>{ta("reset.invalidLink")}</AlertDescription>
        </Alert>
        <Link
          href="/forgot-password"
          className="text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline"
        >
          {ta("reset.newLink")}
        </Link>
      </div>
    );
  }

  function renderSuccess(): React.JSX.Element {
    return (
      <div className="text-center">
        <Link href="/login" className={cn(buttonVariants(), "h-12 w-full text-lg font-semibold")}>
          {ta("reset.toLogin")}
        </Link>
      </div>
    );
  }

  function renderForm(): React.JSX.Element {
    return (
      <>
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
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">{ta("reset.newPassword")}</FormLabel>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <FormControl>
                      <Input
                        type={showPassword ? "text" : "password"}
                        placeholder="••••••••"
                        className="h-12 ps-10 pe-12"
                        autoComplete="new-password"
                        {...field}
                        onChange={(e) => {
                          field.onChange(e);
                          setPasswordScore(checkPasswordStrength(e.target.value));
                        }}
                        disabled={isLoading}
                      />
                    </FormControl>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={
                        showPassword ? ta("common.hidePassword") : ta("common.showPassword")
                      }
                      aria-pressed={showPassword}
                      className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>

                  <div className="mt-2">
                    <div className="mb-1 flex justify-between">
                      <span className="text-xs text-muted-foreground">
                        {ta("register.strength")}
                      </span>
                      <span className="text-xs font-medium">{passwordScore}%</span>
                    </div>
                    <Progress
                      aria-label={ta("register.strength")}
                      value={passwordScore}
                      className="h-2"
                      indicatorClassName={getPasswordStrengthColor(passwordScore)}
                    />
                  </div>

                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">{ta("reset.confirmNew")}</FormLabel>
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={
                        showConfirmPassword ? ta("common.hidePassword") : ta("common.showPassword")
                      }
                      aria-pressed={showConfirmPassword}
                      className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                    >
                      {showConfirmPassword ? (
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

            <Button
              type="submit"
              className="h-12 w-full text-lg font-semibold"
              disabled={isLoading}
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  {ta("reset.submitting")}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {ta("reset.submit")}
                  <ArrowRight className="h-4 w-4" />
                </div>
              )}
            </Button>
          </form>
        </Form>
      </>
    );
  }

  function renderContent(): React.JSX.Element {
    if (!token) {
      return renderInvalidToken();
    }
    if (success) {
      return renderSuccess();
    }
    return renderForm();
  }
}
