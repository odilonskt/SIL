import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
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
  ) {
    return this.service.createCheckout(user.userId, dto.planId);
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
      throw new BadRequestException(
        'Notificação inválida: faltam parâmetros obrigatórios',
      );
    }

    return this.service.handleMercadoPagoWebhook({
      dataId,
      xSignature,
      xRequestId,
    });
  }
}
