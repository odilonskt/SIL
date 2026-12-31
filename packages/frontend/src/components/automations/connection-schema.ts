import * as z from "zod";

export const connectionSchema = z.object({
  // Telegram e Discord ficam fora: conectam pelo bot do SIL em /bots (BR-CHAN-019), sem credencial do usuário.
  platform: z.enum(
    [
      "WHATSAPP",
      "WHATSAPP_ASSISTED",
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
  label: z.string().min(1, "Dê um nome pra essa conexão").max(100),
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

export type ConnectionFormData = z.infer<typeof connectionSchema>;
