import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { LegalService } from './legal.service';

@ApiTags('legal')
@Controller('legal')
export class LegalController {
  constructor(private readonly service: LegalService) {}

  @Public()
  @Get('terms')
  getTermsVersion() {
    return this.service.getTermsVersion();
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Publica a nova versão dos termos e avisa por e-mail as contas ativas (ADMIN)',
  })
  @ApiCreatedResponse({
    description:
      'Resumo do aviso. O e-mail só entra na fila nesta chamada (o envio é assíncrono, com retentativas): `failed` conta o que não entrou na fila.',
    schema: {
      type: 'object',
      properties: {
        version: { type: 'integer', description: 'Versão dos termos publicada' },
        recipients: { type: 'integer', description: 'Contas ativas que deviam receber o aviso' },
        enqueued: { type: 'integer', description: 'E-mails que entraram na fila' },
        failed: { type: 'integer', description: 'E-mails que não entraram na fila' },
      },
    },
  })
  @Post('terms/notify')
  notifyTermsUpdated(@CurrentUser() admin: AuthenticatedUser) {
    return this.service.notifyTermsUpdated(admin.userId);
  }
}
