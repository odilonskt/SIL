import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  RawBody,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get('plans')
  @Public()
  listPlans() {
    return this.service.listPlans();
  }

  @Get('me')
  getMySubscription(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMySubscription(user.userId);
  }

  @Post('checkout')
  createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCheckoutDto,
    @Req() req: Request,
  ) {
    // `req.ip` já respeita TRUST_PROXY_HOPS (applyTrustProxy em main.ts): sem proxy
    // confiável, não usa X-Forwarded-For forjável; com N hops, pega o cliente real.
    return this.service.createCheckout(user.userId, dto.planId, dto.provider, dto.currency, req.ip);
  }

  // Só ADMIN (RolesGuard no servidor). Mantém o throttling padrão (não é webhook).
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Post('webhook-events/:id/reprocess')
  @HttpCode(HttpStatus.OK)
  reprocessWebhookEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.reprocessWebhookEvent(id, user.userId);
  }

  // Sem limite por IP: notificações do Mercado Pago saem de um pool de IPs
  // compartilhado entre todos os lojistas que usam a plataforma deles, então
  // throttlar por IP aqui poderia derrubar webhooks legítimos por causa do
  // tráfego de outra loja. A segurança dessa rota já vem da verificação de
  // assinatura em PaymentsService, não de rate limiting.
  // @SkipThrottle({default:true}) sozinho só pula o throttler "default" — o
  // ThrottlerGuard global confere TODOS os throttlers cadastrados (inclusive
  // "api-key") em toda rota, então sem listar "api-key" aqui também essa
  // rota continuaria limitada por ele (e falhando se o Redis cair).
  @SkipThrottle({ default: true, 'api-key': true })
  @Public()
  @Post('webhooks/mercadopago')
  @HttpCode(HttpStatus.OK)
  async mercadoPagoWebhook(
    @Query('data.id') dataId: string,
    @Headers('x-signature') xSignature: string,
    @Headers('x-request-id') xRequestId: string,
  ) {
    if (!dataId || !xSignature || !xRequestId) {
      throw new BadRequestException('Notificação inválida: faltam parâmetros obrigatórios');
    }

    return this.service.handleMercadoPagoWebhook({
      dataId,
      xSignature,
      xRequestId,
    });
  }

  // Mesmo raciocínio do webhook do Mercado Pago (e do Discord, ver
  // DiscordBotController): os IPs da Stripe são compartilhados entre todos os
  // lojistas que usam a plataforma deles, então throttlar por IP derrubaria
  // webhooks legítimos por tráfego de outro lojista. A segurança vem da
  // verificação de assinatura (Stripe-Signature) em PaymentsService, não de
  // rate limiting. @RawBody() reaproveita o `rawBody: true` já ligado em
  // main.ts para o Discord — nenhuma mudança em main.ts é necessária.
  @SkipThrottle({ default: true, 'api-key': true })
  @Public()
  @Post('webhooks/stripe')
  @HttpCode(HttpStatus.OK)
  async stripeWebhook(
    @Headers('stripe-signature') signature: string | undefined,
    @RawBody() rawBody: Buffer | undefined,
  ) {
    if (!signature) {
      throw new BadRequestException('Notificação inválida: falta o header Stripe-Signature');
    }
    if (!rawBody) {
      throw new BadRequestException('Notificação inválida: corpo da requisição ausente');
    }

    return this.service.handleStripeWebhook(rawBody, signature);
  }
}
