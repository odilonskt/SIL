import { useTranslations } from "next-intl";
import type { UseFormRegister } from "react-hook-form";

import { ExternalLink } from "@/components/ui/external-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretInput } from "@/components/ui/secret-input";

import type { ConnectionFormData } from "./connection-schema";

interface ConnectionPlatformFieldsProps {
  platform: ConnectionFormData["platform"];
  register: UseFormRegister<ConnectionFormData>;
  isSaving: boolean;
}

export function ConnectionPlatformFields({
  platform,
  register,
  isSaving,
}: Readonly<ConnectionPlatformFieldsProps>): React.JSX.Element {
  const t = useTranslations("AssistedPosts");
  switch (platform) {
    case "TELEGRAM":
      return (
        <div className="space-y-4 rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">
            Crie um bot com{" "}
            <ExternalLink href="https://core.telegram.org/bots#how-do-i-create-a-bot">
              @BotFather
            </ExternalLink>
            , copie o token, adicione o bot ao canal/grupo como admin e pegue o chat ID.
          </p>
          <div>
            <Label htmlFor="botToken" className="mb-2 block text-sm font-medium">
              Token do bot
            </Label>
            <SecretInput
              fieldLabel="Token do bot"
              id="botToken"
              {...register("botToken")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="chatId" className="mb-2 block text-sm font-medium">
              Chat ID
            </Label>
            <Input
              id="chatId"
              maxLength={64}
              placeholder="-100123456789"
              {...register("chatId")}
              disabled={isSaving}
            />
          </div>
        </div>
      );
    case "WHATSAPP_ASSISTED":
      return (
        <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
          {t("connectionNote")}
        </p>
      );
    case "WHATSAPP":
      return (
        <div className="space-y-4 rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">
            Use a{" "}
            <ExternalLink href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started">
              WhatsApp Cloud API oficial
            </ExternalLink>{" "}
            (Meta Business). Não há suporte a automação via WhatsApp Web.
          </p>
          <div>
            <Label htmlFor="phoneNumberId" className="mb-2 block text-sm font-medium">
              Phone Number ID
            </Label>
            <Input
              id="phoneNumberId"
              maxLength={32}
              inputMode="numeric"
              {...register("phoneNumberId")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="accessToken" className="mb-2 block text-sm font-medium">
              Access Token
            </Label>
            <SecretInput
              fieldLabel="Access Token"
              id="accessToken"
              {...register("accessToken")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="to" className="mb-2 block text-sm font-medium">
              Número de destino (com DDI)
            </Label>
            <Input
              id="to"
              maxLength={20}
              inputMode="numeric"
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
            No servidor do Discord: Configurações → Integrações → Webhooks → Novo Webhook, escolha o
            canal e copie a URL do webhook.
          </p>
          <div>
            <Label htmlFor="webhookUrl" className="mb-2 block text-sm font-medium">
              URL do webhook
            </Label>
            <SecretInput
              fieldLabel="URL do webhook"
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
            Requer uma conta Instagram Business/Creator conectada a uma Página do Facebook. Gere um
            Access Token de longa duração no{" "}
            <ExternalLink href="https://developers.facebook.com/docs/instagram-platform/instagram-graph-api">
              Meta for Developers
            </ExternalLink>{" "}
            com as permissões de publicação de conteúdo.
          </p>
          <div>
            <Label htmlFor="igUserId" className="mb-2 block text-sm font-medium">
              ID da conta do Instagram
            </Label>
            <Input
              id="igUserId"
              maxLength={32}
              inputMode="numeric"
              {...register("igUserId")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="igAccessToken" className="mb-2 block text-sm font-medium">
              Access Token
            </Label>
            <SecretInput
              fieldLabel="Access Token"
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
            <ExternalLink href="https://developer.twitter.com/en/portal/dashboard">
              X Developer Portal
            </ExternalLink>{" "}
            com permissão de leitura e escrita, gere as chaves de consumidor e o access token do
            usuário que vai postar.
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
            <SecretInput
              fieldLabel="Consumer Secret (API Key Secret)"
              id="xConsumerSecret"
              {...register("xConsumerSecret")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="xAccessToken" className="mb-2 block text-sm font-medium">
              Access Token
            </Label>
            <SecretInput
              fieldLabel="Access Token"
              id="xAccessToken"
              {...register("xAccessToken")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="xAccessTokenSecret" className="mb-2 block text-sm font-medium">
              Access Token Secret
            </Label>
            <SecretInput
              fieldLabel="Access Token Secret"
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
            <ExternalLink href="https://docs.postiz.com/general/settings/developers">
              Postiz
            </ExternalLink>{" "}
            (Cloud ou self-hosted), gere uma API Key em Configurações e copie o Integration ID do
            canal desejado em <code>GET /integrations</code>. O tipo (<code>__type</code>) e as
            configurações extras seguem o schema de cada rede na{" "}
            <ExternalLink href="https://docs.postiz.com/public-api/posts/create">
              documentação do Postiz
            </ExternalLink>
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
            <SecretInput
              fieldLabel="API Key"
              id="postizApiKey"
              {...register("postizApiKey")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="postizIntegrationId" className="mb-2 block text-sm font-medium">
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
            <ExternalLink href="https://mp.weixin.qq.com/">WeChat Official Account</ExternalLink>{" "}
            verificada (服务号) com permissão de publicação. Toda publicação vira um artigo com capa
            — envie a imagem pela Biblioteca de Materiais do WeChat antes e cole o media_id
            permanente retornado.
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
            <SecretInput
              fieldLabel="AppSecret"
              id="wechatAppSecret"
              {...register("wechatAppSecret")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="wechatThumbMediaId" className="mb-2 block text-sm font-medium">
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
            <ExternalLink href="https://open.weibo.com/">Weibo Open Platform</ExternalLink> e gere
            um Access Token com permissão de compartilhamento (statuses/share). A mensagem precisa
            incluir um link do domínio autorizado no seu app.
          </p>
          <div>
            <Label htmlFor="weiboAccessToken" className="mb-2 block text-sm font-medium">
              Access Token
            </Label>
            <SecretInput
              fieldLabel="Access Token"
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
            Crie um app no <ExternalLink href="https://dev.vk.com/">VK Apps</ExternalLink> e gere um
            Access Token com o escopo <code>wall</code>.
          </p>
          <div>
            <Label htmlFor="vkAccessToken" className="mb-2 block text-sm font-medium">
              Access Token
            </Label>
            <SecretInput
              fieldLabel="Access Token"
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
            <ExternalLink href="https://developers.line.biz/console/">
              LINE Official Account
            </ExternalLink>{" "}
            e gere o Channel Access Token de longa duração na Messaging API. A mensagem é enviada
            como broadcast pra todos os seguidores do canal.
          </p>
          <div>
            <Label htmlFor="lineChannelAccessToken" className="mb-2 block text-sm font-medium">
              Channel Access Token
            </Label>
            <SecretInput
              fieldLabel="Channel Access Token"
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
            <ExternalLink href="https://www.notion.so/my-integrations">
              notion.so/my-integrations
            </ExternalLink>
            , copie o token secreto, e compartilhe (botão &quot;Share&quot;) uma página do seu
            workspace com essa integração — cada publicação cria uma página nova dentro dela.
          </p>
          <div>
            <Label htmlFor="notionToken" className="mb-2 block text-sm font-medium">
              Token de integração interna
            </Label>
            <SecretInput
              fieldLabel="Token de integração interna"
              id="notionToken"
              {...register("notionToken")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="notionParentPageId" className="mb-2 block text-sm font-medium">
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
}
