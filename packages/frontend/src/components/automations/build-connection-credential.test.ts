import { buildConnectionCredential } from "./build-connection-credential";
import type { ConnectionFormData } from "./connection-schema";

type Platform = ConnectionFormData["platform"];

function data(platform: Platform, fields: Partial<ConnectionFormData> = {}): ConnectionFormData {
  return { platform, label: "Canal", ...fields };
}

const CASES: {
  platform: Platform;
  fields: Partial<ConnectionFormData>;
  credential: Record<string, unknown>;
  error: string;
}[] = [
  {
    platform: "TELEGRAM",
    fields: { botToken: "123:abc", chatId: "-100123" },
    credential: { botToken: "123:abc", chatId: "-100123" },
    error: "Informe o token do bot e o chat ID",
  },
  {
    platform: "DISCORD",
    fields: { webhookUrl: "https://discord.com/api/webhooks/1/x" },
    credential: { webhookUrl: "https://discord.com/api/webhooks/1/x" },
    error: "Informe a URL do webhook do Discord",
  },
  {
    platform: "WHATSAPP",
    fields: { phoneNumberId: "111", accessToken: "wa-token", to: "5511999999999" },
    credential: { phoneNumberId: "111", accessToken: "wa-token", to: "5511999999999" },
    error: "Informe o Phone Number ID, o Access Token e o número de destino",
  },
  {
    platform: "INSTAGRAM",
    fields: { igUserId: "ig-1", igAccessToken: "ig-token" },
    credential: { igUserId: "ig-1", accessToken: "ig-token" },
    error: "Informe o ID da conta do Instagram e o Access Token",
  },
  {
    platform: "X",
    fields: {
      xConsumerKey: "ck",
      xConsumerSecret: "cs",
      xAccessToken: "at",
      xAccessTokenSecret: "ats",
    },
    credential: {
      consumerKey: "ck",
      consumerSecret: "cs",
      accessToken: "at",
      accessTokenSecret: "ats",
    },
    error: "Informe a Consumer Key, o Consumer Secret, o Access Token e o Access Token Secret",
  },
  {
    platform: "POSTIZ",
    fields: { postizApiKey: "pk", postizIntegrationId: "int-1", postizType: "x" },
    credential: { apiKey: "pk", integrationId: "int-1", type: "x" },
    error: "Informe a API Key, o Integration ID e o tipo da rede (__type) do Postiz",
  },
  {
    platform: "WECHAT",
    fields: { wechatAppId: "wx1", wechatAppSecret: "secret", wechatThumbMediaId: "media-1" },
    credential: { appId: "wx1", appSecret: "secret", thumbMediaId: "media-1" },
    error: "Informe o AppID, o AppSecret e o media_id da imagem de capa",
  },
  {
    platform: "WEIBO",
    fields: { weiboAccessToken: "wb-token" },
    credential: { accessToken: "wb-token" },
    error: "Informe o Access Token do Weibo",
  },
  {
    platform: "VK",
    fields: { vkAccessToken: "vk-token" },
    credential: { accessToken: "vk-token" },
    error: "Informe o Access Token do VK",
  },
  {
    platform: "LINE",
    fields: { lineChannelAccessToken: "line-token" },
    credential: { channelAccessToken: "line-token" },
    error: "Informe o Channel Access Token do LINE",
  },
  {
    platform: "NOTION",
    fields: { notionToken: "secret_x", notionParentPageId: "page-1" },
    credential: { token: "secret_x", parentPageId: "page-1" },
    error: "Informe o token de integração e o ID da página-pai do Notion",
  },
];

describe("buildConnectionCredential", () => {
  it.each(CASES)("$platform: devolve a credencial dos campos válidos", (c) => {
    expect(buildConnectionCredential(data(c.platform, c.fields))).toEqual({
      credential: c.credential,
    });
  });

  it.each(CASES)("$platform: devolve o erro de campo obrigatório e nenhuma credencial", (c) => {
    expect(buildConnectionCredential(data(c.platform))).toEqual({ error: c.error });
  });

  it("TELEGRAM sem chatId devolve o erro", () => {
    expect(buildConnectionCredential(data("TELEGRAM", { botToken: "123:abc" }))).toEqual({
      error: "Informe o token do bot e o chat ID",
    });
  });

  it("NOTION é o ramo final: campos de outra plataforma não a satisfazem", () => {
    expect(
      buildConnectionCredential(data("NOTION", { botToken: "123:abc", chatId: "-100123" }))
    ).toEqual({ error: "Informe o token de integração e o ID da página-pai do Notion" });
  });

  it("ignora campos de outras plataformas", () => {
    expect(
      buildConnectionCredential(
        data("DISCORD", { webhookUrl: "https://d/x", botToken: "ignorado", notionToken: "x" })
      )
    ).toEqual({ credential: { webhookUrl: "https://d/x" } });
  });

  describe("campos opcionais", () => {
    const postiz = { postizApiKey: "pk", postizIntegrationId: "int-1", postizType: "x" };

    it("Postiz inclui baseUrl e settings quando preenchidos", () => {
      expect(
        buildConnectionCredential(
          data("POSTIZ", {
            ...postiz,
            postizBaseUrl: "https://p.exemplo.com",
            postizSettings: '{"who_can_reply_post":"everyone"}',
          })
        )
      ).toEqual({
        credential: {
          apiKey: "pk",
          integrationId: "int-1",
          type: "x",
          baseUrl: "https://p.exemplo.com",
          settings: { who_can_reply_post: "everyone" },
        },
      });
    });

    it.each(["{nao-e-json", "[1,2]", "42", "null"])(
      "Postiz recusa configurações extras inválidas (%s)",
      (settings) => {
        expect(
          buildConnectionCredential(data("POSTIZ", { ...postiz, postizSettings: settings }))
        ).toEqual({
          error: "As configurações extras do Postiz precisam ser um JSON válido (objeto)",
        });
      }
    );

    it("WeChat inclui o autor e VK inclui o ownerId quando preenchidos", () => {
      expect(
        buildConnectionCredential(
          data("WECHAT", {
            wechatAppId: "wx1",
            wechatAppSecret: "secret",
            wechatThumbMediaId: "media-1",
            wechatAuthor: "Ana",
          })
        )
      ).toEqual({
        credential: { appId: "wx1", appSecret: "secret", thumbMediaId: "media-1", author: "Ana" },
      });
      expect(
        buildConnectionCredential(data("VK", { vkAccessToken: "vk-token", vkOwnerId: "-123" }))
      ).toEqual({ credential: { accessToken: "vk-token", ownerId: "-123" } });
    });
  });

  it("WHATSAPP_ASSISTED não exige credencial e a oficial continua exigindo", () => {
    expect(buildConnectionCredential(data("WHATSAPP_ASSISTED", {}))).toEqual({ credential: {} });
    expect(buildConnectionCredential(data("WHATSAPP", {}))).toEqual({
      error: "Informe o Phone Number ID, o Access Token e o número de destino",
    });
  });
});
