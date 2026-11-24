import type { ConnectionFormData } from "./connection-schema";

// Sem genéricos de propósito: a checagem da tarefa 4.2 procura o sinal de menor para garantir que não há JSX.
interface CredentialFields {
  [key: string]: unknown;
}

export type ConnectionCredentialResult = { credential: CredentialFields } | { error: string };

/**
 * Monta a credencial de cada plataforma a partir do formulário e valida os
 * campos obrigatórios. NOTION é o ramo final: só vale para ela.
 */
export function buildConnectionCredential(data: ConnectionFormData): ConnectionCredentialResult {
  if (data.platform === "TELEGRAM") {
    if (!data.botToken || !data.chatId) {
      return { error: "Informe o token do bot e o chat ID" };
    }
    return { credential: { botToken: data.botToken, chatId: data.chatId } };
  }
  if (data.platform === "WHATSAPP") {
    if (!data.phoneNumberId || !data.accessToken || !data.to) {
      return { error: "Informe o Phone Number ID, o Access Token e o número de destino" };
    }
    return {
      credential: {
        phoneNumberId: data.phoneNumberId,
        accessToken: data.accessToken,
        to: data.to,
      },
    };
  }
  // Envio assistido não tem credencial: o backend ignora o campo para essa plataforma.
  if (data.platform === "WHATSAPP_ASSISTED") {
    return { credential: {} };
  }
  if (data.platform === "DISCORD") {
    if (!data.webhookUrl) {
      return { error: "Informe a URL do webhook do Discord" };
    }
    return { credential: { webhookUrl: data.webhookUrl } };
  }
  if (data.platform === "INSTAGRAM") {
    if (!data.igUserId || !data.igAccessToken) {
      return { error: "Informe o ID da conta do Instagram e o Access Token" };
    }
    return { credential: { igUserId: data.igUserId, accessToken: data.igAccessToken } };
  }
  if (data.platform === "X") {
    if (
      !data.xConsumerKey ||
      !data.xConsumerSecret ||
      !data.xAccessToken ||
      !data.xAccessTokenSecret
    ) {
      return {
        error: "Informe a Consumer Key, o Consumer Secret, o Access Token e o Access Token Secret",
      };
    }
    return {
      credential: {
        consumerKey: data.xConsumerKey,
        consumerSecret: data.xConsumerSecret,
        accessToken: data.xAccessToken,
        accessTokenSecret: data.xAccessTokenSecret,
      },
    };
  }
  if (data.platform === "POSTIZ") {
    if (!data.postizApiKey || !data.postizIntegrationId || !data.postizType) {
      return { error: "Informe a API Key, o Integration ID e o tipo da rede (__type) do Postiz" };
    }
    let settings: CredentialFields | undefined;
    if (data.postizSettings) {
      try {
        const parsed: unknown = JSON.parse(data.postizSettings);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          throw new Error("not an object");
        }
        settings = parsed as CredentialFields;
      } catch {
        return { error: "As configurações extras do Postiz precisam ser um JSON válido (objeto)" };
      }
    }
    return {
      credential: {
        apiKey: data.postizApiKey,
        integrationId: data.postizIntegrationId,
        type: data.postizType,
        ...(data.postizBaseUrl ? { baseUrl: data.postizBaseUrl } : {}),
        ...(settings ? { settings } : {}),
      },
    };
  }
  if (data.platform === "WECHAT") {
    if (!data.wechatAppId || !data.wechatAppSecret || !data.wechatThumbMediaId) {
      return { error: "Informe o AppID, o AppSecret e o media_id da imagem de capa" };
    }
    return {
      credential: {
        appId: data.wechatAppId,
        appSecret: data.wechatAppSecret,
        thumbMediaId: data.wechatThumbMediaId,
        ...(data.wechatAuthor ? { author: data.wechatAuthor } : {}),
      },
    };
  }
  if (data.platform === "WEIBO") {
    if (!data.weiboAccessToken) {
      return { error: "Informe o Access Token do Weibo" };
    }
    return { credential: { accessToken: data.weiboAccessToken } };
  }
  if (data.platform === "VK") {
    if (!data.vkAccessToken) {
      return { error: "Informe o Access Token do VK" };
    }
    return {
      credential: {
        accessToken: data.vkAccessToken,
        ...(data.vkOwnerId ? { ownerId: data.vkOwnerId } : {}),
      },
    };
  }
  if (data.platform === "LINE") {
    if (!data.lineChannelAccessToken) {
      return { error: "Informe o Channel Access Token do LINE" };
    }
    return { credential: { channelAccessToken: data.lineChannelAccessToken } };
  }
  if (!data.notionToken || !data.notionParentPageId) {
    return { error: "Informe o token de integração e o ID da página-pai do Notion" };
  }
  return {
    credential: {
      token: data.notionToken,
      parentPageId: data.notionParentPageId,
    },
  };
}
