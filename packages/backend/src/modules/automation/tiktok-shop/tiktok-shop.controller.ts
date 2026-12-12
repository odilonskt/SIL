import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PlanFeatureGuard } from '../guards/plan-feature.guard';
import { TikTokShopService } from './tiktok-shop.service';

@ApiTags('automation')
@Controller('automation/tiktok')
export class TikTokShopController {
  constructor(private readonly service: TikTokShopService) {}

  @UseGuards(PlanFeatureGuard)
  @Get('connect')
  async connect(@CurrentUser() user: AuthenticatedUser) {
    return { authorizeUrl: await this.service.getAuthorizeUrl(user.userId) };
  }

  // Chamado pelo próprio TikTok Shop redirecionando o navegador de volta —
  // não carrega o cookie de sessão (navegação vinda de outro site com
  // cookie SameSite=strict), por isso é @Public() e usa o `state` assinado
  // pra identificar o usuário, não o JWT normal.
  @Public()
  @Get('callback')
  async callback(@Query('code') code: string, @Query('state') state: string, @Res() res: Response) {
    if (typeof code !== 'string' || !code || typeof state !== 'string' || !state) {
      throw new BadRequestException('Parâmetros code e state são obrigatórios');
    }
    const { frontendRedirect } = await this.service.handleCallback(code, state);
    return res.redirect(frontendRedirect);
  }

  @UseGuards(PlanFeatureGuard)
  @Get('connections/:connectionId/products')
  listEligibleProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('connectionId') connectionId: string,
  ) {
    return this.service.listEligibleProducts(user.userId, connectionId);
  }

  @UseGuards(PlanFeatureGuard)
  @Post('connections/:connectionId/products/:productId/link')
  generateProductLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('connectionId') connectionId: string,
    @Param('productId') productId: string,
  ) {
    return this.service.generateProductLink(user.userId, connectionId, productId);
  }
}
