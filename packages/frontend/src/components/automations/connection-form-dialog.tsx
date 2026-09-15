"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { PLATFORM_LABEL, type SocialConnection, type SocialPlatform } from "./types";

const connectionSchema = z.object({
  platform: z.enum(["TELEGRAM", "DISCORD", "WHATSAPP", "INSTAGRAM", "X"], {
    error: "Selecione uma plataforma",
  }),
  label: z.string().min(1, "Dê um nome pra essa conexão"),
  botToken: z.string().optional(),
  chatId: z.string().optional(),
  webhookUrl: z.string().optional(),
  phoneNumberId: z.string().optional(),
  accessToken: z.string().optional(),
  to: z.string().optional(),
  igUserId: z.string().optional(),
  igAccessToken: z.string().optional(),
  xConsumerKey: z.string().optional(),
  xConsumerSecret: z.string().optional(),
  xAccessToken: z.string().optional(),
  xAccessTokenSecret: z.string().optional(),
});

type ConnectionFormData = z.infer<typeof connectionSchema>;

interface ConnectionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (connection: SocialConnection) => void;
}

export function ConnectionFormDialog({
  open,
  onOpenChange,
  onCreated,
}: ConnectionFormDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ConnectionFormData>({
    resolver: zodResolver(connectionSchema),
    defaultValues: { platform: "TELEGRAM", label: "" },
  });

  const platform = watch("platform");

  const onSubmit = async (data: ConnectionFormData) => {
    let credential: Record<string, string>;
    if (data.platform === "TELEGRAM") {
      if (!data.botToken || !data.chatId) {
        setError("Informe o token do bot e o chat ID");
        return;
      }
      credential = { botToken: data.botToken, chatId: data.chatId };
    } else if (data.platform === "WHATSAPP") {
      if (!data.phoneNumberId || !data.accessToken || !data.to) {
        setError("Informe o Phone Number ID, o Access Token e o número de destino");
        return;
      }
      credential = { phoneNumberId: data.phoneNumberId, accessToken: data.accessToken, to: data.to };
    } else if (data.platform === "DISCORD") {
      if (!data.webhookUrl) {
        setError("Informe a URL do webhook do Discord");
        return;
      }
      credential = { webhookUrl: data.webhookUrl };
    } else if (data.platform === "INSTAGRAM") {
      if (!data.igUserId || !data.igAccessToken) {
        setError("Informe o ID da conta do Instagram e o Access Token");
        return;
      }
      credential = { igUserId: data.igUserId, accessToken: data.igAccessToken };
    } else {
      if (
        !data.xConsumerKey ||
        !data.xConsumerSecret ||
        !data.xAccessToken ||
        !data.xAccessTokenSecret
      ) {
        setError("Informe a Consumer Key, o Consumer Secret, o Access Token e o Access Token Secret");
        return;
      }
      credential = {
        consumerKey: data.xConsumerKey,
        consumerSecret: data.xConsumerSecret,
        accessToken: data.xAccessToken,
        accessTokenSecret: data.xAccessTokenSecret,
      };
    }

    setIsSaving(true);
    setError("");
    try {
      const response = await api.post<SocialConnection>("/automation/connections", {
        platform: data.platform,
        label: data.label,
        credential: JSON.stringify(credential),
      });
      onCreated(response.data);
      onOpenChange(false);
      reset({ platform: "TELEGRAM", label: "" });
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao conectar o canal"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Conectar canal</DialogTitle>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <Label className="mb-2 block text-sm font-medium">Plataforma</Label>
            <Controller
              name="platform"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v as SocialPlatform)}
                  disabled={isSaving}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TELEGRAM">{PLATFORM_LABEL.TELEGRAM}</SelectItem>
                    <SelectItem value="DISCORD">{PLATFORM_LABEL.DISCORD}</SelectItem>
                    <SelectItem value="WHATSAPP">{PLATFORM_LABEL.WHATSAPP}</SelectItem>
                    <SelectItem value="INSTAGRAM">{PLATFORM_LABEL.INSTAGRAM}</SelectItem>
                    <SelectItem value="X">{PLATFORM_LABEL.X}</SelectItem>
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
              {...register("label")}
              disabled={isSaving}
            />
            {errors.label && (
              <p className="mt-1 text-sm text-destructive">{errors.label.message}</p>
            )}
          </div>

          {platform === "TELEGRAM" ? (
            <div className="space-y-4 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                Crie um bot com{" "}
                <a
                  href="https://core.telegram.org/bots#how-do-i-create-a-bot"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  @BotFather
                </a>
                , copie o token, adicione o bot ao canal/grupo como admin e pegue o chat ID.
              </p>
              <div>
                <Label htmlFor="botToken" className="mb-2 block text-sm font-medium">
                  Token do bot
                </Label>
                <Input id="botToken" {...register("botToken")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="chatId" className="mb-2 block text-sm font-medium">
                  Chat ID
                </Label>
                <Input id="chatId" placeholder="-100123456789" {...register("chatId")} disabled={isSaving} />
              </div>
            </div>
          ) : platform === "WHATSAPP" ? (
            <div className="space-y-4 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                Use a{" "}
                <a
                  href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  WhatsApp Cloud API oficial
                </a>{" "}
                (Meta Business). Não há suporte a automação via WhatsApp Web.
              </p>
              <div>
                <Label htmlFor="phoneNumberId" className="mb-2 block text-sm font-medium">
                  Phone Number ID
                </Label>
                <Input id="phoneNumberId" {...register("phoneNumberId")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="accessToken" className="mb-2 block text-sm font-medium">
                  Access Token
                </Label>
                <Input id="accessToken" {...register("accessToken")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="to" className="mb-2 block text-sm font-medium">
                  Número de destino (com DDI)
                </Label>
                <Input id="to" placeholder="5511999999999" {...register("to")} disabled={isSaving} />
              </div>
            </div>
          ) : platform === "DISCORD" ? (
            <div className="space-y-4 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                No servidor do Discord: Configurações → Integrações → Webhooks → Novo Webhook,
                escolha o canal e copie a URL do webhook.
              </p>
              <div>
                <Label htmlFor="webhookUrl" className="mb-2 block text-sm font-medium">
                  URL do webhook
                </Label>
                <Input
                  id="webhookUrl"
                  placeholder="https://discord.com/api/webhooks/..."
                  {...register("webhookUrl")}
                  disabled={isSaving}
                />
              </div>
            </div>
          ) : platform === "INSTAGRAM" ? (
            <div className="space-y-4 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                Requer uma conta Instagram Business/Creator conectada a uma Página do Facebook.
                Gere um Access Token de longa duração no{" "}
                <a
                  href="https://developers.facebook.com/docs/instagram-platform/instagram-graph-api"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  Meta for Developers
                </a>{" "}
                com as permissões de publicação de conteúdo.
              </p>
              <div>
                <Label htmlFor="igUserId" className="mb-2 block text-sm font-medium">
                  ID da conta do Instagram
                </Label>
                <Input id="igUserId" {...register("igUserId")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="igAccessToken" className="mb-2 block text-sm font-medium">
                  Access Token
                </Label>
                <Input id="igAccessToken" {...register("igAccessToken")} disabled={isSaving} />
              </div>
            </div>
          ) : (
            <div className="space-y-4 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                Crie um app no{" "}
                <a
                  href="https://developer.twitter.com/en/portal/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  X Developer Portal
                </a>{" "}
                com permissão de leitura e escrita, gere as chaves de consumidor e o access
                token do usuário que vai postar.
              </p>
              <div>
                <Label htmlFor="xConsumerKey" className="mb-2 block text-sm font-medium">
                  Consumer Key (API Key)
                </Label>
                <Input id="xConsumerKey" {...register("xConsumerKey")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="xConsumerSecret" className="mb-2 block text-sm font-medium">
                  Consumer Secret (API Key Secret)
                </Label>
                <Input id="xConsumerSecret" {...register("xConsumerSecret")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="xAccessToken" className="mb-2 block text-sm font-medium">
                  Access Token
                </Label>
                <Input id="xAccessToken" {...register("xAccessToken")} disabled={isSaving} />
              </div>
              <div>
                <Label htmlFor="xAccessTokenSecret" className="mb-2 block text-sm font-medium">
                  Access Token Secret
                </Label>
                <Input
                  id="xAccessTokenSecret"
                  {...register("xAccessTokenSecret")}
                  disabled={isSaving}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Conectando..." : "Conectar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
