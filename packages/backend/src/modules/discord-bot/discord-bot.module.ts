import { Module } from '@nestjs/common';
import { AutomationModule } from '../automation/automation.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { DiscordBotService } from './application/discord-bot.service';
import { DiscordRestClient } from './infrastructure/discord-rest.client';
import { DiscordSignatureVerifier } from './infrastructure/discord-signature.verifier';
import { DiscordBotController } from './presentation/discord-bot.controller';

@Module({
  imports: [PrismaModule, RedisModule, AutomationModule],
  controllers: [DiscordBotController],
  providers: [DiscordBotService, DiscordRestClient, DiscordSignatureVerifier],
})
export class DiscordBotModule {}
