import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  RawBody,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { DiscordBotService } from '../application/discord-bot.service';
import { DiscordSignatureVerifier } from '../infrastructure/discord-signature.verifier';
import {
  DiscordInteraction,
  DiscordInteractionType,
} from '../interfaces/discord-interaction.interface';

@ApiTags('discord-bot')
@Controller('discord-bot')
export class DiscordBotController {
  constructor(
    private readonly service: DiscordBotService,
    private readonly signatureVerifier: DiscordSignatureVerifier,
  ) {}

  // Endpoint de interações do Discord: sem JWT (é o Discord batendo aqui),
  // sem rate limit por IP (os IPs do Discord são compartilhados entre
  // todos os bots da plataforma deles) — a autenticidade vem da assinatura
  // Ed25519, verificada sobre o corpo bruto da requisição.
  @SkipThrottle({ default: true, 'api-key': true })
  @Public()
  @Post('interactions')
  @HttpCode(HttpStatus.OK)
  async interactions(
    @Body() interaction: DiscordInteraction,
    @Headers('x-signature-ed25519') signature: string | undefined,
    @Headers('x-signature-timestamp') timestamp: string | undefined,
    @RawBody() rawBody: Buffer | undefined,
  ) {
    if (!this.signatureVerifier.verify(signature, timestamp, rawBody)) {
      // 401, não 403: o Discord exige 401 em assinatura inválida e testa isso de propósito de tempos em
      // tempos; se o endpoint falhar, ele remove a URL de interações e avisa por e-mail.
      throw new UnauthorizedException('Assinatura inválida');
    }

    if (interaction.type === DiscordInteractionType.PING) {
      return { type: 1 };
    }

    return this.service.handleCommand(interaction);
  }

  @Get('status')
  async status(@CurrentUser() user: AuthenticatedUser) {
    return { linked: await this.service.isLinked(user.userId) };
  }

  @Post('link-code')
  async createLinkCode(@CurrentUser() user: AuthenticatedUser) {
    const code = await this.service.createLinkCode(user.userId);
    return {
      command: `/vincular codigo:${code}`,
      expiresInMinutes: 15,
    };
  }

  // Conexão de canal pelo bot da plataforma (BR-CHAN-019): o usuário gera o código aqui, adiciona o bot ao servidor e
  // executa o comando no canal. Uso único, 15 minutos, amarrado a quem o gerou.
  @Post('connect-code')
  async createConnectCode(@CurrentUser() user: AuthenticatedUser) {
    const code = await this.service.createConnectCode(user.userId);
    return {
      code,
      command: `/conectar codigo:${code}`,
      expiresInMinutes: 15,
    };
  }

  @Post('unlink')
  async unlink(@CurrentUser() user: AuthenticatedUser) {
    await this.service.unlink(user.userId);
    return { message: 'Conta desconectada do Discord' };
  }
}
