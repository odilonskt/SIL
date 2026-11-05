import { Controller, Get, Ip, Param, Headers, Query, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { AffiliateLinksService } from './affiliate-links.service';

@ApiTags('affiliate-links')
@Public()
@Controller('r')
export class RedirectController {
  constructor(private readonly service: AffiliateLinksService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Redirecionar clique de link de afiliado e registrar atribuição',
    description:
      'Rota pública (sem autenticação). Registra o clique e redireciona para a URL do marketplace. ' +
      'Se "t" estiver ausente, inválido ou pertencer a outro link, o clique é registrado sem origem ' +
      '(salesPostTargetId/platform nulos) e o redirect responde 302 normalmente — nunca 4xx por causa de "t". ' +
      'Cliques repetidos do mesmo IP dentro da janela de CLICK_DEDUP_SECONDS não geram novo registro.',
  })
  @ApiParam({ name: 'id', description: 'Id do AffiliateLink' })
  @ApiQuery({
    name: 't',
    required: false,
    description: 'Id do SalesPostTarget que originou o clique (atribuição por post/canal)',
  })
  @ApiResponse({ status: 302, description: 'Redireciona para a URL gerada do marketplace' })
  @ApiResponse({ status: 404, description: 'AffiliateLink não encontrado' })
  async redirect(
    @Param('id') id: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
    // Id opaco do SalesPostTarget que originou o clique (ver
    // AffiliateLinksService.registerClickAndGetTarget): nunca derruba o
    // redirect quando ausente/inválido/de outro link.
    @Query('t') salesPostTargetId: string | undefined,
    @Res() res: Response,
  ) {
    const target = await this.service.registerClickAndGetTarget(
      id,
      ip,
      userAgent,
      salesPostTargetId,
    );
    return res.redirect(302, target);
  }
}
