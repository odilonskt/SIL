import { Injectable } from '@nestjs/common';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { DiscordPublisher } from './discord.publisher';
import { InstagramPublisher } from './instagram.publisher';
import { SaasFeedPublisher } from './saas-feed.publisher';
import { SocialPublisher } from './social-publisher.interface';
import { TelegramPublisher } from './telegram.publisher';
import { TikTokShopPublisher } from './tiktok-shop.publisher';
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
    };

    return publishers[platform];
  }
}
