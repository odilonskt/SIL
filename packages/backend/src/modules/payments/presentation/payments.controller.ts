import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  PayloadTooLargeException,
  Post,
  Query,
  RawBody,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { CreatePublicationPackCheckoutDto } from './dto/create-publication-pack-checkout.dto';
import { PaymentsService } from '../application/payments.service';

// Teto do corpo do webhook (notificações têm poucos KB), antes de gastar HMAC ou banco. O parser do Express já recusa
// acima de 100 KB (413); isto é a segunda camada.
const WEBHOOK_MAX_BODY_BYTES = 64 * 1024;

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get('plans')
  @Public()
  @ApiOperation({ summary: 'Lista os planos ativos (catálogo público, preço base em BRL)' })
  listPlans() {
    return this.service.listPlans();
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Assinatura do usuário autenticado e seus últimos 20 pagamentos' })
  getMySubscription(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMySubscription(user.userId);
  }

  @Get('me/history')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Histórico de pagamentos do usuário autenticado',
    description:
      'Só os pagamentos do próprio usuário. `id` é o número da transação (o mesmo do checkout e do ' +
      'recibo); `currency` em ISO 4217 minúsculo e `amountInMinor` na menor unidade da moeda; ' +
      '`expiresAt` é o fim do prazo do checkout.',
  })
  @ApiResponse({ status: 200, description: 'Até 50 pagamentos, mais recentes primeiro' })
  getMyPaymentHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyPaymentHistory(user.userId);
  }

  @Post('subscription/cancel')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 }, 'api-key': { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Cancela a assinatura paga: o acesso continua até expiresAt, sem reembolso',
  })
  @ApiResponse({ status: 409, description: 'NO_ACTIVE_PAID_SUBSCRIPTION' })
  cancelSubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.service.cancelSubscription(user.userId, { ip, userAgent });
  }

  @Post('subscription/reactivate')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 }, 'api-key': { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Desfaz o cancelamento antes do fim do período' })
  @ApiResponse({ status: 409, description: 'NO_ACTIVE_PAID_SUBSCRIPTION' })
  reactivateSubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.service.reactivateSubscription(user.userId, { ip, userAgent });
  }

  @Post('checkout')
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 }, 'api-key': { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Cria o checkout de um plano no Mercado Pago (Checkout Pro, BRL)',
    description:
      'Devolve `checkoutUrl`, `transactionId` (o `Payment.id`) e `expiresAt` (fim do prazo do checkout). ' +
      '`provider` só aceita "mercadopago" e `currency` só "brl"; os dois são opcionais.',
  })
  @ApiBadRequestResponse({ description: 'Plano sem preço ou dados inválidos' })
  @ApiResponse({ status: 503, description: 'Mercado Pago não configurado ou fora do ar' })
  createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCheckoutDto,
    @Req() req: Request,
  ) {
    // `req.ip` já respeita TRUST_PROXY_HOPS (applyTrustProxy em main.ts): sem proxy
    // confiável, não usa X-Forwarded-For forjável; com N hops, pega o cliente real.
    return this.service.createCheckout(user.userId, dto.planId, req.ip);
  }

  @Post('publication-pack/checkout')
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 }, 'api-key': { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Cria o checkout do pacote de posts extras (Mercado Pago, pagamento único, BRL)',
    description:
      'O corpo traz só `offerId` (`pack_250_12m` ou `pack_250_1m`): quantidade, validade, valor e moeda vêm do ' +
      'servidor e o usuário vem do token; qualquer outro campo é recusado (400). Oferta sem preço definido ' +
      'responde 400 "oferta indisponível". O saldo só é creditado quando o Mercado Pago confirma o pagamento ' +
      '(webhook). Devolve `checkoutUrl` e `transactionId` (o `Payment.id`).',
  })
  @ApiResponse({
    status: 201,
    description: 'Checkout criado: redirecione o usuário para `checkoutUrl`',
  })
  @ApiBadRequestResponse({ description: 'Oferta inválida, indisponível ou campos não permitidos' })
  @ApiResponse({ status: 403, description: 'Usuário inativo' })
  @ApiResponse({ status: 503, description: 'Mercado Pago não configurado ou fora do ar' })
  createPublicationPackCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePublicationPackCheckoutDto,
    @Req() req: Request,
  ) {
    // Mesmo cuidado do checkout de plano: `req.ip` já respeita TRUST_PROXY_HOPS.
    return this.service.createPublicationPackCheckout(user.userId, dto.offerId, req.ip);
  }

  // Sem throttle por IP (mesmo raciocínio do webhook do Discord): os IPs do Mercado Pago são compartilhados entre
  // lojistas. A segurança vem da assinatura `x-signature` e da consulta do pagamento na API.
  @SkipThrottle({ default: true, 'api-key': true })
  @Public()
  @Post('webhooks/mercadopago')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Webhook do Mercado Pago (autenticado por x-signature, não por JWT)',
    description:
      'Tópico `payment`: o corpo é ignorado; o pagamento de `data.id` é consultado na API antes de qualquer ' +
      'efeito. Outros tópicos respondem 200 sem efeito.',
  })
  @ApiResponse({ status: 200, description: '`duplicate: true` quando o evento já foi processado' })
  @ApiResponse({ status: 401, description: 'Assinatura inválida ou fora da tolerância' })
  @ApiResponse({ status: 413, description: 'Corpo acima do limite' })
  mercadoPagoWebhook(
    @Query() query: Record<string, string>,
    @Headers() headers: Record<string, string>,
    @RawBody() rawBody: Buffer | undefined,
  ) {
    if (rawBody && rawBody.length > WEBHOOK_MAX_BODY_BYTES) {
      throw new PayloadTooLargeException('Corpo da notificação acima do limite');
    }
    return this.service.handleWebhook({ headers, query });
  }
}
