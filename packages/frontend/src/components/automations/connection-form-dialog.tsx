"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";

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

import { PLATFORM_LABEL, type SocialConnection } from "./types";

const connectionSchema = z.object({
  platform: z.enum(
    [
      "TELEGRAM",
      "DISCORD",
      "WHATSAPP",
      "INSTAGRAM",
      "X",
      "POSTIZ",
      "WECHAT",
      "WEIBO",
      "VK",
      "LINE",
      "NOTION",
    ],
    { error: "Selecione uma plataforma" }
  ),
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
  postizBaseUrl: z.string().optional(),
  postizApiKey: z.string().optional(),
  postizIntegrationId: z.string().optional(),
  postizType: z.string().optional(),
  postizSettings: z.string().optional(),
  wechatAppId: z.string().optional(),
  wechatAppSecret: z.string().optional(),
  wechatThumbMediaId: z.string().optional(),
  wechatAuthor: z.string().optional(),
  weiboAccessToken: z.string().optional(),
  vkAccessToken: z.string().optional(),
  vkOwnerId: z.string().optional(),
  lineChannelAccessToken: z.string().optional(),
  notionToken: z.string().optional(),
  notionParentPageId: z.string().optional(),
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
}: Readonly<ConnectionFormDialogProps>) {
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
    let credential: Record<string, unknown>;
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
      credential = {
        phoneNumberId: data.phoneNumberId,
        accessToken: data.accessToken,
        to: data.to,
      };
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
    } else if (data.platform === "X") {
      if (
        !data.xConsumerKey ||
        !data.xConsumerSecret ||
        !data.xAccessToken ||
        !data.xAccessTokenSecret
      ) {
        setError(
          "Informe a Consumer Key, o Consumer Secret, o Access Token e o Access Token Secret"
        );
        return;
      }
      credential = {
        consumerKey: data.xConsumerKey,
        consumerSecret: data.xConsumerSecret,
        accessToken: data.xAccessToken,
        accessTokenSecret: data.xAccessTokenSecret,
      };
    } else if (data.platform === "POSTIZ") {
      if (!data.postizApiKey || !data.postizIntegrationId || !data.postizType) {
        setError("Informe a API Key, o Integration ID e o tipo da rede (__type) do Postiz");
        return;
      }
      let settings: Record<string, unknown> | undefined;
      if (data.postizSettings) {
        try {
          const parsed: unknown = JSON.parse(data.postizSettings);
          if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
            throw new Error("not an object");
          }
          settings = parsed as Record<string, unknown>;
        } catch {
          setError("As configurações extras do Postiz precisam ser um JSON válido (objeto)");
          return;
        }
      }
      credential = {
        apiKey: data.postizApiKey,
        integrationId: data.postizIntegrationId,
        type: data.postizType,
        ...(data.postizBaseUrl ? { baseUrl: data.postizBaseUrl } : {}),
        ...(settings ? { settings } : {}),
      };
    } else if (data.platform === "WECHAT") {
      if (!data.wechatAppId || !data.wechatAppSecret || !data.wechatThumbMediaId) {
        setError("Informe o AppID, o AppSecret e o media_id da imagem de capa");
        return;
      }
      credential = {
        appId: data.wechatAppId,
        appSecret: data.wechatAppSecret,
        thumbMediaId: data.wechatThumbMediaId,
        ...(data.wechatAuthor ? { author: data.wechatAuthor } : {}),
      };
    } else if (data.platform === "WEIBO") {
      if (!data.weiboAccessToken) {
        setError("Informe o Access Token do Weibo");
        return;
      }
      credential = { accessToken: data.weiboAccessToken };
    } else if (data.platform === "VK") {
      if (!data.vkAccessToken) {
        setError("Informe o Access Token do VK");
        return;
      }
      credential = {
        accessToken: data.vkAccessToken,
        ...(data.vkOwnerId ? { ownerId: data.vkOwnerId } : {}),
      };
    } else if (data.platform === "LINE") {
      if (!data.lineChannelAccessToken) {
        setError("Informe o Channel Access Token do LINE");
        return;
      }
      credential = { channelAccessToken: data.lineChannelAccessToken };
    } else {
      if (!data.notionToken || !data.notionParentPageId) {
        setError("Informe o token de integração e o ID da página-pai do Notion");
        return;
      }
      credential = {
        token: data.notionToken,
        parentPageId: data.notionParentPageId,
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

        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
          <div>
            <Label className="mb-2 block text-sm font-medium">Plataforma</Label>
            <Controller
              name="platform"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v)}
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
                    <SelectItem value="POSTIZ">{PLATFORM_LABEL.POSTIZ}</SelectItem>
                    <SelectItem value="WECHAT">{PLATFORM_LABEL.WECHAT}</SelectItem>
                    <SelectItem value="WEIBO">{PLATFORM_LABEL.WEIBO}</SelectItem>
                    <SelectItem value="VK">{PLATFORM_LABEL.VK}</SelectItem>
                    <SelectItem value="LINE">{PLATFORM_LABEL.LINE}</SelectItem>
                    <SelectItem value="NOTION">{PLATFORM_LABEL.NOTION}</SelectItem>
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

          {(() => {
            switch (platform) {
              case "TELEGRAM":
                return (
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
                      <Input
                        id="chatId"
                        placeholder="-100123456789"
                        {...register("chatId")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              case "WHATSAPP":
                return (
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
                      <Input
                        id="phoneNumberId"
                        {...register("phoneNumberId")}
                        disabled={isSaving}
                      />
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
                      <Input
                        id="to"
                        placeholder="5511999999999"
                        {...register("to")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              case "DISCORD":
                return (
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
                );
              case "INSTAGRAM":
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Requer uma conta Instagram Business/Creator conectada a uma Página do
                      Facebook. Gere um Access Token de longa duração no{" "}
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
                      <Input
                        id="igAccessToken"
                        {...register("igAccessToken")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              case "X":
                return (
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
                      <Input
                        id="xConsumerSecret"
                        {...register("xConsumerSecret")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label htmlFor="xAccessToken" className="mb-2 block text-sm font-medium">
                        Access Token
                      </Label>
                      <Input id="xAccessToken" {...register("xAccessToken")} disabled={isSaving} />
                    </div>
                    <div>
                      <Label
                        htmlFor="xAccessTokenSecret"
                        className="mb-2 block text-sm font-medium"
                      >
                        Access Token Secret
                      </Label>
                      <Input
                        id="xAccessTokenSecret"
                        {...register("xAccessTokenSecret")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              case "POSTIZ":
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Conecte suas redes no{" "}
                      <a
                        href="https://docs.postiz.com/general/settings/developers"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        Postiz
                      </a>{" "}
                      (Cloud ou self-hosted), gere uma API Key em Configurações e copie o
                      Integration ID do canal desejado em <code>GET /integrations</code>. O tipo (
                      <code>__type</code>) e as configurações extras seguem o schema de cada rede na{" "}
                      <a
                        href="https://docs.postiz.com/public-api/posts/create"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        documentação do Postiz
                      </a>
                      .
                    </p>
                    <div>
                      <Label htmlFor="postizBaseUrl" className="mb-2 block text-sm font-medium">
                        URL da instância (deixe em branco para usar o Postiz Cloud)
                      </Label>
                      <Input
                        id="postizBaseUrl"
                        placeholder="https://meu-postiz.exemplo.com/api/public/v1"
                        {...register("postizBaseUrl")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label htmlFor="postizApiKey" className="mb-2 block text-sm font-medium">
                        API Key
                      </Label>
                      <Input id="postizApiKey" {...register("postizApiKey")} disabled={isSaving} />
                    </div>
                    <div>
                      <Label
                        htmlFor="postizIntegrationId"
                        className="mb-2 block text-sm font-medium"
                      >
                        Integration ID (canal conectado no Postiz)
                      </Label>
                      <Input
                        id="postizIntegrationId"
                        {...register("postizIntegrationId")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label htmlFor="postizType" className="mb-2 block text-sm font-medium">
                        Tipo da rede no Postiz (__type)
                      </Label>
                      <Input
                        id="postizType"
                        placeholder="x, instagram, telegram, linkedin..."
                        {...register("postizType")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label htmlFor="postizSettings" className="mb-2 block text-sm font-medium">
                        Configurações extras (JSON, opcional)
                      </Label>
                      <Input
                        id="postizSettings"
                        placeholder='{"who_can_reply_post":"everyone"}'
                        {...register("postizSettings")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              case "WECHAT":
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Requer uma{" "}
                      <a
                        href="https://mp.weixin.qq.com/"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        WeChat Official Account
                      </a>{" "}
                      verificada (服务号) com permissão de publicação. Toda publicação vira um
                      artigo com capa — envie a imagem pela Biblioteca de Materiais do WeChat antes
                      e cole o media_id permanente retornado.
                    </p>
                    <div>
                      <Label htmlFor="wechatAppId" className="mb-2 block text-sm font-medium">
                        AppID
                      </Label>
                      <Input id="wechatAppId" {...register("wechatAppId")} disabled={isSaving} />
                    </div>
                    <div>
                      <Label htmlFor="wechatAppSecret" className="mb-2 block text-sm font-medium">
                        AppSecret
                      </Label>
                      <Input
                        id="wechatAppSecret"
                        {...register("wechatAppSecret")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label
                        htmlFor="wechatThumbMediaId"
                        className="mb-2 block text-sm font-medium"
                      >
                        media_id da imagem de capa (permanente)
                      </Label>
                      <Input
                        id="wechatThumbMediaId"
                        {...register("wechatThumbMediaId")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label htmlFor="wechatAuthor" className="mb-2 block text-sm font-medium">
                        Autor (opcional)
                      </Label>
                      <Input id="wechatAuthor" {...register("wechatAuthor")} disabled={isSaving} />
                    </div>
                  </div>
                );
              case "WEIBO":
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Crie um app no{" "}
                      <a
                        href="https://open.weibo.com/"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        Weibo Open Platform
                      </a>{" "}
                      e gere um Access Token com permissão de compartilhamento (statuses/share). A
                      mensagem precisa incluir um link do domínio autorizado no seu app.
                    </p>
                    <div>
                      <Label htmlFor="weiboAccessToken" className="mb-2 block text-sm font-medium">
                        Access Token
                      </Label>
                      <Input
                        id="weiboAccessToken"
                        {...register("weiboAccessToken")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              case "VK":
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Crie um app no{" "}
                      <a
                        href="https://dev.vk.com/"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        VK Apps
                      </a>{" "}
                      e gere um Access Token com o escopo <code>wall</code>.
                    </p>
                    <div>
                      <Label htmlFor="vkAccessToken" className="mb-2 block text-sm font-medium">
                        Access Token
                      </Label>
                      <Input
                        id="vkAccessToken"
                        {...register("vkAccessToken")}
                        disabled={isSaving}
                      />
                    </div>
                    <div>
                      <Label htmlFor="vkOwnerId" className="mb-2 block text-sm font-medium">
                        Owner ID (opcional; padrão é o dono do token)
                      </Label>
                      <Input id="vkOwnerId" {...register("vkOwnerId")} disabled={isSaving} />
                    </div>
                  </div>
                );
              case "LINE":
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Crie um{" "}
                      <a
                        href="https://developers.line.biz/console/"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        LINE Official Account
                      </a>{" "}
                      e gere o Channel Access Token de longa duração na Messaging API. A mensagem é
                      enviada como broadcast pra todos os seguidores do canal.
                    </p>
                    <div>
                      <Label
                        htmlFor="lineChannelAccessToken"
                        className="mb-2 block text-sm font-medium"
                      >
                        Channel Access Token
                      </Label>
                      <Input
                        id="lineChannelAccessToken"
                        {...register("lineChannelAccessToken")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
              default:
                return (
                  <div className="space-y-4 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Crie uma integração interna em{" "}
                      <a
                        href="https://www.notion.so/my-integrations"
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        notion.so/my-integrations
                      </a>
                      , copie o token secreto, e compartilhe (botão &quot;Share&quot;) uma página do
                      seu workspace com essa integração — cada publicação cria uma página nova
                      dentro dela.
                    </p>
                    <div>
                      <Label htmlFor="notionToken" className="mb-2 block text-sm font-medium">
                        Token de integração interna
                      </Label>
                      <Input id="notionToken" {...register("notionToken")} disabled={isSaving} />
                    </div>
                    <div>
                      <Label
                        htmlFor="notionParentPageId"
                        className="mb-2 block text-sm font-medium"
                      >
                        ID da página-pai
                      </Label>
                      <Input
                        id="notionParentPageId"
                        placeholder="ex.: 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d"
                        {...register("notionParentPageId")}
                        disabled={isSaving}
                      />
                    </div>
                  </div>
                );
            }
          })()}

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
