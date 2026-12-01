"use client";

import { useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { SettingsSkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedbackDialog } from "@/components/ui/feedback-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { LiveRegion } from "@/components/ui/live-region";
import api from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { DiscordLinkCard } from "./discord-link-card";
import { TelegramLinkCard } from "./telegram-link-card";
import { TwoFactorCard } from "./two-factor-card";

const buildChangePasswordSchema = (mismatch: string) =>
  z
    .object({
      currentPassword: z.string().min(1, "Informe sua senha atual"),
      newPassword: z
        .string()
        .min(8, "Senha deve ter pelo menos 8 caracteres")
        .regex(/[A-Z]/, "Deve conter pelo menos uma letra maiúscula")
        .regex(/[a-z]/, "Deve conter pelo menos uma letra minúscula")
        .regex(/\d/, "Deve conter pelo menos um número")
        .regex(/[!@#$%^&*]/, "Deve conter pelo menos um caractere especial"),
      confirmPassword: z.string(),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: mismatch,
      path: ["confirmPassword"],
    });

type ChangePasswordFormData = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

export function ChangePasswordForm() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const tForms = useTranslations("Forms");
  const tLive = useTranslations("Live");
  const schema = useMemo(() => buildChangePasswordSchema(tForms("passwordMismatch")), [tForms]);

  const form = useForm<ChangePasswordFormData>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const onSubmit = async (data: ChangePasswordFormData) => {
    setIsSaving(true);
    setError("");
    setSuccess(false);

    try {
      await api.post("/auth/change-password", {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
      setSuccess(true);
      form.reset();
    } catch (err) {
      setError(
        getApiErrorStatus(err) === 401
          ? "Senha atual incorreta."
          : getApiErrorMessage(err, "Erro ao alterar a senha")
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (isAuthLoading) {
    return <SettingsSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para acessar as configurações." />;
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Configurações</h1>
      <p className="mt-1 text-sm text-muted-foreground">Gerencie as configurações da sua conta</p>

      <Link
        href="/settings/credentials"
        className="mt-6 flex items-center justify-between rounded-lg border border-border p-4 text-sm transition-colors hover:bg-muted"
      >
        <span>
          <span className="block font-medium">Credenciais</span>
          <span className="text-muted-foreground">
            Chaves de API e IDs de afiliado por marketplace
          </span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </Link>

      <Link
        href="/settings/billing"
        className="mt-3 flex items-center justify-between rounded-lg border border-border p-4 text-sm transition-colors hover:bg-muted"
      >
        <span>
          <span className="block font-medium">Assinatura e pagamentos</span>
          <span className="text-muted-foreground">
            Seu plano atual, upgrade e histórico de pagamentos
          </span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </Link>

      <TelegramLinkCard />

      <DiscordLinkCard />

      <TwoFactorCard />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle role="heading" aria-level={2} className="text-lg">
            Alterar senha
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <LiveRegion>{success ? tLive("saved") : ""}</LiveRegion>
          <FeedbackDialog
            open={success}
            onOpenChange={(open) => setSuccess(open)}
            variant="success"
            title="Senha alterada"
            description="Senha alterada com sucesso."
            actionLabel="Entendi"
          />

          <Form {...form}>
            <form
              onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
              className="space-y-4"
              noValidate
            >
              <FormField
                control={form.control}
                name="currentPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-medium">Senha atual</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="current-password"
                        {...field}
                        disabled={isSaving}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="newPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-medium">Nova senha</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        {...field}
                        disabled={isSaving}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-medium">Confirmar nova senha</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        {...field}
                        disabled={isSaving}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Salvando..." : "Alterar senha"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
