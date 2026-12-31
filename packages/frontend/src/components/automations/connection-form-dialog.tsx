"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";

import { ChannelLogo } from "@/components/brand/platform-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { buildConnectionCredential } from "./build-connection-credential";
import { ConnectionPlatformFields } from "./connection-platform-fields";
import { connectionSchema, type ConnectionFormData } from "./connection-schema";
import { PLATFORM_LABEL, type SocialConnection } from "./types";

const FORM_PLATFORMS = connectionSchema.shape.platform.options;
const LABEL_MAX = 100;

interface ConnectionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (connection: SocialConnection) => void;
}

export function ConnectionFormDialog({
  open,
  onOpenChange,
  onCreated,
}: Readonly<ConnectionFormDialogProps>) {
  const t = useTranslations("Credentials");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ConnectionFormData>({
    resolver: zodResolver(connectionSchema),
    defaultValues: { platform: "WHATSAPP_ASSISTED", label: "" },
  });

  const values = watch();
  const platform = values.platform;
  // Botão só habilita com tudo preenchido; enquanto isso, o motivo fica escrito ao lado dele.
  const preview = buildConnectionCredential(values);
  let blockedReason = "";
  if (!values.label.trim()) {
    blockedReason = t("needName");
  } else if ("error" in preview) {
    blockedReason = preview.error;
  }

  const onSubmit = async (data: ConnectionFormData) => {
    const built = buildConnectionCredential(data);
    if ("error" in built) {
      setError(built.error);
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      const response = await api.post<SocialConnection>("/automation/connections", {
        platform: data.platform,
        label: data.label,
        credential: JSON.stringify(built.credential),
      });
      onCreated(response.data);
      onOpenChange(false);
      reset({ platform: "WHATSAPP_ASSISTED", label: "" });
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao conectar o canal"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Com 6 campos (WeChat, Postiz) o formulário passa da altura de celular: a rolagem fica dentro do modal. */}
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Conectar canal</DialogTitle>
          <DialogDescription className="sr-only">
            Informe as credenciais do canal que será conectado.
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          Telegram e Discord usam o bot do SIL, sem token:{" "}
          <Link href="/bots/telegram" className="underline underline-offset-4">
            conectar Telegram
          </Link>{" "}
          ·{" "}
          <Link href="/bots/discord" className="underline underline-offset-4">
            conectar Discord
          </Link>
          . Para publicar em grupos com o seu número,{" "}
          <Link href="/bots/whatsapp" className="underline underline-offset-4">
            conectar WhatsApp por QR Code
          </Link>
          .
        </p>

        {error && (
          <Alert ref={errorRef} tabIndex={-1} variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="connection-platform" className="mb-2 block text-sm font-medium">
              Plataforma
            </Label>
            <Controller
              name="platform"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v)}
                  disabled={isSaving}
                >
                  <SelectTrigger id="connection-platform">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>{t("channels")}</SelectLabel>
                      {FORM_PLATFORMS.map((value) => (
                        <SelectItem key={value} value={value}>
                          <ChannelLogo platform={value} label={PLATFORM_LABEL[value]} withName />
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div>
            <Label htmlFor="label" className="mb-2 block text-sm font-medium">
              Nome da conexão
            </Label>
            <Input
              id="label"
              placeholder="Ex.: Canal de ofertas"
              maxLength={LABEL_MAX}
              {...register("label")}
              disabled={isSaving}
              aria-invalid={errors.label ? true : undefined}
              aria-describedby={errors.label ? "connection-label-error" : undefined}
            />
            {errors.label && (
              <p id="connection-label-error" className="mt-1 text-sm text-destructive">
                {errors.label.message}
              </p>
            )}
          </div>

          <ConnectionPlatformFields platform={platform} register={register} isSaving={isSaving} />

          {blockedReason && (
            <p id="connection-blocked-reason" className="text-sm text-muted-foreground">
              {blockedReason}
            </p>
          )}

          <DialogFooter>
            <Button
              type="submit"
              disabled={isSaving || blockedReason !== ""}
              aria-describedby={blockedReason ? "connection-blocked-reason" : undefined}
            >
              {isSaving ? "Conectando..." : "Conectar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
