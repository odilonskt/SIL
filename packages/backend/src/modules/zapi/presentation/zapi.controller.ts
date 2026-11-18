import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PlanFeatureGuard } from '../../automation/guards/plan-feature.guard';
import { ZapiAccessService } from '../application/zapi-access.service';
import { ZapiConnectionService } from '../application/zapi-connection.service';
import { AcceptZapiConsentDto, CreateZapiConnectionDto, ZapiInstanceDto } from './dto/zapi.dto';

// Rotas que recebem credencial de terceiro ou chamam a Z-API: teto de tentativas baixo.
const STRICT = { default: { limit: 10, ttl: 60000 } };

/**
 * Todas as rotas da Z-API ficam aqui, separadas de `/automation/connections` de propósito: é um canal não oficial,
 * com termo de risco próprio, limites próprios e verificação de grupo. A camada só traduz HTTP; as regras estão em
 * `application/` e `domain/`. Documentação: docs/ZAPI_WHATSAPP_GRUPOS.md.
 */
@ApiTags('zapi')
@UseGuards(PlanFeatureGuard)
@Controller('zapi')
export class ZapiController {
  constructor(
    private readonly access: ZapiAccessService,
    private readonly connections: ZapiConnectionService,
  ) {}

  @ApiOperation({ summary: 'Estado do aceite do termo de risco da Z-API' })
  @Get('consent')
  getConsent(@CurrentUser() user: AuthenticatedUser) {
    return this.access.getConsent(user.userId);
  }

  @ApiOperation({ summary: 'Aceita o termo de risco da Z-API (opt-in obrigatório)' })
  @Post('consent')
  acceptConsent(@CurrentUser() user: AuthenticatedUser, @Body() _dto: AcceptZapiConsentDto) {
    return this.access.acceptConsent(user.userId);
  }

  @ApiOperation({
    summary: 'Limites anti-banimento do usuário (plano, hora, intervalo, silêncio, aquecimento)',
  })
  @Get('limits')
  getLimits(@CurrentUser() user: AuthenticatedUser) {
    return this.access.getLimits(user.userId);
  }

  // A tela repete esta chamada a cada poucos segundos enquanto o cliente escaneia: teto maior que o das demais.
  @ApiOperation({
    summary:
      'Pareamento por QR Code: devolve o QR atual (ou {connected:true, botPhone}); não grava as credenciais',
  })
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(200)
  @Post('instance/pairing')
  pairing(@CurrentUser() user: AuthenticatedUser, @Body() dto: ZapiInstanceDto) {
    return this.connections.pairing(user.userId, dto);
  }

  @ApiOperation({ summary: 'Lista os grupos de uma instância Z-API (não grava as credenciais)' })
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('groups/discover')
  discoverGroups(@CurrentUser() user: AuthenticatedUser, @Body() dto: ZapiInstanceDto) {
    return this.connections.discoverGroups(user.userId, dto);
  }

  @ApiOperation({
    summary:
      'Conecta um grupo (exige bot administrador e grupo só-admin-fala; credenciais gravadas cifradas)',
  })
  @Throttle(STRICT)
  @Post('connections')
  connect(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateZapiConnectionDto) {
    return this.connections.connect(user.userId, dto);
  }

  @ApiOperation({ summary: 'Grupos de WhatsApp conectados pela Z-API' })
  @Get('connections')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.connections.list(user.userId);
  }

  @ApiOperation({
    summary: 'Reconfere agora se o bot ainda é admin e se o grupo ainda é só-admin-fala',
  })
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(200)
  @Post('connections/:id/verify')
  verify(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.connections.verify(user.userId, id);
  }

  @ApiOperation({ summary: 'Remove a conexão do grupo' })
  @Delete('connections/:id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.connections.remove(user.userId, id);
  }
}
