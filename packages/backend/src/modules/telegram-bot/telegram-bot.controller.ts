import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Ip,
  Logger,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { TelegramReplyError } from './telegram-api.client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { timingSafeStringEqual } from '../shared/crypto/timing-safe-equal';
import { RedisService } from '../shared/redis/redis.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';
import { TelegramBotService } from './telegram-bot.service';

/** Falhas de segredo por IP toleradas antes de passar a responder 429 (#80). */
export const TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS = 10;
/** Janela fixa (segundos) do contador de falhas por IP. */
export const TELEGRAM_WEBHOOK_INVALID_WINDOW_SECONDS = 15 * 60;
/** Por quanto tempo lembrar de um `update_id` já tratado. O Telegram reentrega em não-2xx, sem prazo documentado. */
export const TELEGRAM_UPDATE_DEDUPE_TTL_SECONDS = 24 * 60 * 60;

@ApiTags('telegram-bot')
@Controller('telegram-bot')
export class TelegramBotController {
  private readonly logger = new Logger(TelegramBotController.name);

  constructor(
    private readonly service: TelegramBotService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  // Webhook público do Telegram: sem JWT (é o Telegram batendo aqui, não um
  // usuário logado) e sem rate limit por IP (os updates vêm dos IPs do
  // próprio Telegram, compartilhados entre todos os bots — como no webhook
  // do Mercado Pago). A autenticidade da chamada é garantida pelo secret
  // token abaixo, não pelo rate limit. O segredo é comparado PRIMEIRO e um
  // segredo válido sempre é processado: bloquear antes dele deixaria qualquer
  // pessoa derrubar o bot (IP do proxy ou do Telegram queimado de propósito).
  // As tentativas INVÁLIDAS são contadas por IP no Redis como defesa em
  // profundidade; passou do teto, o IP inválido recebe 429 em vez de 403.
  @SkipThrottle({ default: true, 'api-key': true })
  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Body() update: TelegramUpdate,
    @Headers('x-telegram-bot-api-secret-token') secretToken: string | undefined,
    @Ip() ip: string,
  ) {
    const expectedSecret = this.config.get<string>('TELEGRAM_WEBHOOK_SECRET');
    const isValid =
      !!expectedSecret && !!secretToken && timingSafeStringEqual(secretToken, expectedSecret);

    if (isValid) {
      // Só depois do segredo válido: quem não o tem não consegue queimar o update_id de ninguém.
      const dedupeKey = Number.isInteger(update.update_id)
        ? `telegram-webhook:update:${update.update_id}`
        : null;
      if (
        dedupeKey &&
        !(await this.redis.claimOnce(dedupeKey, TELEGRAM_UPDATE_DEDUPE_TTL_SECONDS))
      ) {
        // Reentrega (timeout ou 5xx anterior): já tratado, responde 200 para o Telegram parar de repetir.
        return { ok: true, duplicate: true };
      }
      try {
        await this.service.handleUpdate(update);
      } catch (error) {
        if (error instanceof TelegramReplyError) {
          // O trabalho já foi feito; só a resposta falhou. Manter a chave evita repetir o efeito na reentrega.
          this.logger.warn(
            `Falha ao responder no Telegram (update ${update.update_id}): ${error.message}`,
          );
          return { ok: true, replyFailed: true };
        }
        // Falhou: o 5xx faz o Telegram reentregar, então a chave sai para a reentrega valer.
        if (dedupeKey) await this.redis.release(dedupeKey);
        throw error;
      }
      return { ok: true };
    }

    const failuresKey = `telegram-webhook:invalid:${ip}`;
    if ((await this.redis.getCounter(failuresKey)) >= TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS) {
      // Já bloqueado: não incrementa de novo (o TTL da janela continua o da primeira falha).
      throw new HttpException('Muitas tentativas inválidas', HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.redis.incrementCounter(failuresKey, TELEGRAM_WEBHOOK_INVALID_WINDOW_SECONDS);
    throw new ForbiddenException('Assinatura inválida');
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

  // Conexão de grupo/canal pelo bot da plataforma (BR-CHAN-019): o usuário gera o código aqui, adiciona o bot ao chat
  // e envia `/conectar CODIGO` nele. Uso único, 15 minutos, amarrado a quem o gerou.
  @Post('connect-code')
  async createConnectCode(@CurrentUser() user: AuthenticatedUser) {
    const username = this.config.get<string>('TELEGRAM_BOT_USERNAME');
    if (!username) {
      throw new ForbiddenException('Bot do Telegram ainda não configurado nesta instância');
    }

    const code = await this.service.createConnectCode(user.userId);
    return {
      code,
      command: `/conectar ${code}`,
      botUsername: username,
      expiresInMinutes: 15,
    };
  }

  @Post('unlink')
  async unlink(@CurrentUser() user: AuthenticatedUser) {
    await this.service.unlink(user.userId);
    return { message: 'Conta desconectada do Telegram' };
  }
}
