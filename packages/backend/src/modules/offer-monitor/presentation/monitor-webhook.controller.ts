import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  RawBody,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../../auth/decorators/public.decorator';
import { GroupWebhookService } from '../application/group-webhook.service';

const WEBHOOK_LIMIT_PER_MINUTE = 1200;

/**
 * Recebe os eventos do Omni Z-API. Pública: a autenticação é a assinatura HMAC de cada entrega, não o JWT. O limite por
 * IP é GENEROSO (1200/min) e não zero: o IP de origem é o do Omni, compartilhado por todos os clientes dele, então um
 * teto baixo derrubaria entregas legítimas; mas sem teto nenhum qualquer um faria o servidor consultar o banco e
 * decifrar um segredo a cada requisição não autenticada. O throttler `api-key` não se aplica a esta rota e é pulado.
 * O corpo é lido cru (`req.rawBody`, ligado em `main.ts`) porque a assinatura é sobre os bytes enviados.
 * Sempre responde rápido: a entrada só grava URL e hash na fila; o trabalho pesado fica no ciclo do monitor.
 */
@ApiTags('monitors')
@SkipThrottle({ 'api-key': true })
@Throttle({ default: { limit: WEBHOOK_LIMIT_PER_MINUTE, ttl: 60_000 } })
@Public()
@Controller('monitors/webhooks')
export class MonitorWebhookController {
  constructor(private readonly webhooks: GroupWebhookService) {}

  @ApiOperation({
    summary: 'Webhook do Omni Z-API (autenticado por x-webhook-signature, não por JWT)',
  })
  @HttpCode(HttpStatus.OK)
  @Post('omni/:endpointId')
  async receive(
    @Param('endpointId', ParseUUIDPipe) endpointId: string,
    @Headers('x-webhook-signature') signatureHeader: string | undefined,
    @Headers('x-idempotency-key') idempotencyKey: string | undefined,
    @RawBody() rawBody: Buffer | undefined,
    @Body() payload: unknown,
  ): Promise<{ status: string }> {
    if (!rawBody) {
      throw new BadRequestException('Corpo ausente');
    }
    const outcome = await this.webhooks.handle({
      endpointId,
      signatureHeader,
      idempotencyKey,
      rawBody: rawBody.toString('utf8'),
      payload,
    });
    return { status: outcome };
  }
}
