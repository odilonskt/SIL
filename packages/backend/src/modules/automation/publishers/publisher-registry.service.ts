import { Injectable } from '@nestjs/common';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { ZapiPublisher } from '../../zapi/zapi.publisher';
import { DiscordPublisher } from './discord.publisher';
import { InstagramPublisher } from './instagram.publisher';
import { LinePublisher } from './line.publisher';
import { NotionPublisher } from './notion.publisher';
import { PostizPublisher } from './postiz.publisher';
import { SaasFeedPublisher } from './saas-feed.publisher';
import { SocialPublisher } from './social-publisher.interface';
import { TelegramPublisher } from './telegram.publisher';
import { TikTokShopPublisher } from './tiktok-shop.publisher';
import { VkPublisher } from './vk.publisher';
import { WeChatPublisher } from './wechat.publisher';
import { WeiboPublisher } from './weibo.publisher';
import { WhatsAppAssistedPublisher } from './whatsapp-assisted.publisher';
import { WhatsAppPublisher } from './whatsapp.publisher';
import { XPublisher } from './x.publisher';

@Injectable()
export class PublisherRegistryService {
  constructor(
    private readonly telegram: TelegramPublisher,
    private readonly discord: DiscordPublisher,
    private readonly whatsapp: WhatsAppPublisher,
    private readonly instagram: InstagramPublisher,
    private readonly saasFeed: SaasFeedPublisher,
    private readonly x: XPublisher,
    private readonly tiktokShop: TikTokShopPublisher,
    private readonly postiz: PostizPublisher,
    private readonly wechat: WeChatPublisher,
    private readonly weibo: WeiboPublisher,
    private readonly vk: VkPublisher,
    private readonly line: LinePublisher,
    private readonly notion: NotionPublisher,
    private readonly whatsappAssisted: WhatsAppAssistedPublisher,
    private readonly zapi: ZapiPublisher,
  ) {}

  resolve(platform: SocialPlatform): SocialPublisher {
    const publishers: Record<SocialPlatform, SocialPublisher> = {
      TELEGRAM: this.telegram,
      DISCORD: this.discord,
      WHATSAPP: this.whatsapp,
      INSTAGRAM: this.instagram,
      SAAS_FEED: this.saasFeed,
      X: this.x,
      TIKTOK_SHOP: this.tiktokShop,
      POSTIZ: this.postiz,
      WECHAT: this.wechat,
      WEIBO: this.weibo,
      VK: this.vk,
      LINE: this.line,
      NOTION: this.notion,
      WHATSAPP_ASSISTED: this.whatsappAssisted,
      WHATSAPP_ZAPI: this.zapi,
    };

    return publishers[platform];
  }
}
