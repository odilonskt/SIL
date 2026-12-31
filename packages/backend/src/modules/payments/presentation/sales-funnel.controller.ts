import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../auth/decorators/public.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { SalesFunnelService } from '../application/sales-funnel.service';
import { FunnelQueryDto, TrackFunnelStepDto } from './dto/sales-funnel.dto';

@ApiTags('payments')
@Controller('payments')
export class SalesFunnelController {
  constructor(private readonly funnel: SalesFunnelService) {}

  // shortcut: rota pública, só o limite por IP segura número inflado; é métrica interna, não base de cobrança.
  @Public()
  @Post('funnel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60000 }, 'api-key': { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Conta um passo do funil de vendas (anônimo, só contador diário)' })
  track(@Body() dto: TrackFunnelStepDto) {
    return this.funnel.track(dto.step);
  }

  @Get('admin/funnel')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Funil de vendas dos últimos N dias (ADMIN)' })
  summary(@Query() query: FunnelQueryDto) {
    return this.funnel.summary(query.days ?? 30);
  }
}
