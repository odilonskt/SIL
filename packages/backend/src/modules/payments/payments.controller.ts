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
  PayloadTooLargeException,
  Post,
  Query,
  RawBody,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { CreatePublicationPackCheckoutDto } from './dto/create-publication-pack-checkout.dto';
import { PaymentsService } from './payments.service';

// Teto do corpo do webhook da Stripe (eventos têm poucos KB). Conferido antes da assinatura: corpo enorme nunca
// chega a gastar HMAC nem banco. O parser do Express já recusa acima de 100 KB (413); isto é a segunda camada.
const STRIPE_WEBHOOK_MAX_BODY_BYTES = 256 * 1024;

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
      '`expiresAt` é o fim do prazo do checkout Stripe (null no Mercado Pago).',
  })
  @ApiResponse({ status: 200, description: 'Até 50 pagamentos, mais recentes primeiro' })
  getMyPaymentHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyPaymentHistory(user.userId);
  }

  @Post('checkout')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cria um checkout de plano (Mercado Pago em BRL ou Stripe em moeda habilitada)',
    description:
      'Stripe: `currency` obrigatória, precisa estar em STRIPE_ENABLED_CURRENCIES e ter PlanPrice no ' +
      'plano; o checkout vence em STRIPE_CHECKOUT_TTL_MINUTES. Devolve `checkoutUrl` e `transactionId` ' +
      '(o `Payment.id`).',
  })
  @ApiBadRequestResponse({
    description: 'Moeda desabilitada, sem preço no plano ou dados inválidos',
  })
  @ApiResponse({ status: 503, description: 'Provedor não configurado' })
  createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCheckoutDto,
    @Req() req: Request,
  ) {
    // `req.ip` já respeita TRUST_PROXY_HOPS (applyTrustProxy em main.ts): sem proxy
    // confiável, não usa X-Forwarded-For forjável; com N hops, pega o cliente real.
    return this.service.createCheckout(user.userId, dto.planId, dto.provider, dto.currency, req.ip);
  }

  @Post('publication-pack/checkout')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cria o checkout do pacote de posts extras (Stripe, pagamento único, BRL)',
    description:
      'O corpo traz só `offerId` (`pack_250_12m` ou `pack_250_1m`): quantidade, validade, valor e moeda vêm do ' +
      'servidor e o usuário vem do token; qualquer outro campo é recusado (400). Oferta sem preço definido ' +
      'responde 400 "oferta indisponível". O saldo só é creditado quando a Stripe confirma o pagamento ' +
      '(webhook). Devolve `checkoutUrl` e `transactionId` (o `Payment.id`).',
  })
  @ApiResponse({
    status: 201,
    description: 'Checkout criado: redirecione o usuário para `checkoutUrl`',
  })
  @ApiBadRequestResponse({ description: 'Oferta inválida, indisponível ou campos não permitidos' })
  @ApiResponse({ status: 403, description: 'Usuário inativo' })
  @ApiResponse({ status: 503, description: 'Stripe não configurada' })
  createPublicationPackCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePublicationPackCheckoutDto,
    @Req() req: Request,
  ) {
    // Mesmo cuidado do checkout de plano: `req.ip` já respeita TRUST_PROXY_HOPS.
    return this.service.createPublicationPackCheckout(user.userId, dto.offerId, req.ip);
  }

  // Só ADMIN (RolesGuard no servidor). Mantém o throttling padrão (não é webhook).
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Post('webhook-events/:id/reprocess')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'ADMIN: reprocessa um evento de webhook do Mercado Pago em FAILED' })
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
  @ApiOperation({ summary: 'Webhook do Mercado Pago (autenticado por x-signature, não por JWT)' })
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
  @ApiOperation({
    summary: 'Webhook da Stripe (autenticado por Stripe-Signature, não por JWT)',
    description:
      'Trata checkout.session.completed/async_payment_succeeded/async_payment_failed/expired, ' +
      'payment_intent.payment_failed, charge.refunded e charge.dispute.created/closed; outros tipos ' +
      'respondem 200 sem efeito. Assinatura fora da tolerância de timestamp = 401.',
  })
  @ApiResponse({ status: 200, description: '`duplicate: true` quando o evento já foi processado' })
  @ApiResponse({ status: 401, description: 'Assinatura inválida ou fora da tolerância' })
  @ApiResponse({ status: 413, description: 'Corpo acima do limite' })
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
    if (rawBody.length > STRIPE_WEBHOOK_MAX_BODY_BYTES) {
      throw new PayloadTooLargeException('Corpo da notificação acima do limite');
    }

    return this.service.handleStripeWebhook(rawBody, signature);
  }
}
