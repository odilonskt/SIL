"use client";

import { useRef, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";

import { SilBotConnectDialog } from "@/components/bots/sil-bot-connect-dialog";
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
import { ZapiWhatsappPage } from "@/components/zapi/zapi-whatsapp-page";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { buildConnectionCredential } from "./build-connection-credential";
import { ConnectionPlatformFields } from "./connection-platform-fields";
import { connectionSchema, type ConnectionFormData } from "./connection-schema";
import { PLATFORM_LABEL, type SocialConnection } from "./types";

const FORM_PLATFORMS = connectionSchema.shape.platform.options;
const LABEL_MAX = 100;

/** Canais que não pedem credencial: cada um abre a própria etapa por cima deste diálogo. */
const STEPS = [
  {
    value: "WHATSAPP",
    name: "WhatsApp",
    descriptionKey: "whatsappDesc",
    actionKey: "connectWhatsapp",
  },
  {
    value: "TELEGRAM",
    name: "Telegram",
    descriptionKey: "telegramDesc",
    actionKey: "connectTelegram",
  },
  { value: "DISCORD", name: "Discord", descriptionKey: "discordDesc", actionKey: "connectDiscord" },
] as const;

interface ConnectionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (connection: SocialConnection) => void;
  /** Fim de uma etapa de QR Code ou bot: a conexão nasce fora deste formulário, recarregue a lista. */
  onStepClosed: () => void;
}

export function ConnectionFormDialog({
  open,
  onOpenChange,
  onCreated,
  onStepClosed,
}: Readonly<ConnectionFormDialogProps>) {
  const t = useTranslations("Credentials");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useFocusOnError<HTMLDivElement>(error);
  const [step, setStep] = useState<(typeof STEPS)[number]["value"] | null>(null);
  const stepOpener = useRef<HTMLButtonElement | null>(null);

  const closeStep = () => {
    setStep(null);
    onStepClosed();
  };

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

        {/* Padrão de diretório de integrações: logo, nome, uma frase e a ação; a configuração só abre no clique. */}
        <ul className="space-y-2">
          {STEPS.map(({ value, name, descriptionKey, actionKey }) => (
            <li
              key={value}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-white">
                <ChannelLogo platform={value} label={name} decorative />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{name}</p>
                <p className="text-xs text-muted-foreground">{t(descriptionKey)}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t(actionKey)}
                onClick={(event) => {
                  stepOpener.current = event.currentTarget;
                  setStep(value);
                }}
              >
                {t("connect")}
              </Button>
            </li>
          ))}
        </ul>
        <h3 className="pt-2 text-sm font-medium">{t("otherChannels")}</h3>

        {step === "WHATSAPP" && (
          <Dialog open onOpenChange={(isOpen) => !isOpen && closeStep()}>
            <DialogContent
              className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                stepOpener.current?.focus();
              }}
            >
              <DialogHeader>
                <DialogTitle>{t("qrTitle")}</DialogTitle>
                <DialogDescription>{t("qrDescription")}</DialogDescription>
              </DialogHeader>
              {/* sem o bloco, o mx-auto da tela encolhe como item do grid e o menu de passos estoura no celular */}
              <div className="min-w-0">
                <ZapiWhatsappPage />
              </div>
            </DialogContent>
          </Dialog>
        )}
        {(step === "TELEGRAM" || step === "DISCORD") && (
          <SilBotConnectDialog platform={step} returnFocusTo={stepOpener} onClose={closeStep} />
        )}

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
