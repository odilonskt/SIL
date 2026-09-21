import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { timingSafeStringEqual } from '../shared/crypto/timing-safe-equal';
import { TelegramUpdate } from './interfaces/telegram-update.interface';
import { TelegramBotService } from './telegram-bot.service';

@ApiTags('telegram-bot')
@Controller('telegram-bot')
export class TelegramBotController {
  constructor(
    private readonly service: TelegramBotService,
    private readonly config: ConfigService,
  ) {}

  // Webhook público do Telegram: sem JWT (é o Telegram batendo aqui, não um
  // usuário logado) e sem rate limit por IP (os updates vêm dos IPs do
  // próprio Telegram, compartilhados entre todos os bots — como no webhook
  // do Mercado Pago). A autenticidade da chamada é garantida pelo secret
  // token abaixo, não pelo rate limit.
  @SkipThrottle({ default: true, 'api-key': true })
  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Body() update: TelegramUpdate,
    @Headers('x-telegram-bot-api-secret-token') secretToken: string | undefined,
  ) {
    const expectedSecret = this.config.get<string>('TELEGRAM_WEBHOOK_SECRET');
    if (!expectedSecret || !secretToken || !timingSafeStringEqual(secretToken, expectedSecret)) {
      throw new ForbiddenException('Assinatura inválida');
    }

    await this.service.handleUpdate(update);
    return { ok: true };
  }

  @Get('status')
  async status(@CurrentUser() user: AuthenticatedUser) {
    return { linked: await this.service.isLinked(user.userId) };
  }

  @Post('link-code')
  async createLinkCode(@CurrentUser() user: AuthenticatedUser) {
    const username = this.config.get<string>('TELEGRAM_BOT_USERNAME');
    if (!username) {
      throw new ForbiddenException('Bot do Telegram ainda não configurado nesta instância');
    }

    const code = await this.service.createDeepLinkCode(user.userId);
    return {
      deepLink: `https://t.me/${username}?start=${code}`,
      expiresInMinutes: 15,
    };
  }

  @Post('unlink')
  async unlink(@CurrentUser() user: AuthenticatedUser) {
    await this.service.unlink(user.userId);
    return { message: 'Conta desconectada do Telegram' };
  }
}
