import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { expandShortLink } from '../shared/http/expand-short-link';
import { parseHttpsUrl } from '../shared/http/parse-https-url';
import { AffiliateLinksService } from './affiliate-links.service';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';

@ApiTags('affiliate-links')
@Controller('affiliate-links')
export class AffiliateLinksController {
  constructor(private readonly service: AffiliateLinksService) {}

  // Cada chamada vai à API da loja e gasta cota do plano; 30/min passa de qualquer uso humano. Os dois
  // nomes do throttler, como no preview (pular só um deixaria o outro limite global valendo sozinho).
  @Post()
  @Throttle({
    default: { limit: 30, ttl: 60000 },
    'api-key': { limit: 30, ttl: 60000 },
  })
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAffiliateLinkDto) {
    // Só na borda HTTP: chamadas internas (cupons) seguem direto para o service.
    // Link encurtado do app da loja (amzn.to, shope.ee...) vira a URL completa do produto.
    const url = await expandShortLink(parseHttpsUrl(dto.productUrl));
    return this.service.create(user.userId, { ...dto, productUrl: url.toString() });
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.userId);
  }
}
