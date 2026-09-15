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
