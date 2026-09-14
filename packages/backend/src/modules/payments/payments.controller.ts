import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments/webhooks')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Public()
  @Post('mercadopago')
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
