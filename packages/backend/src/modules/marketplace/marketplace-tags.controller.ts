import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ParseEnumPipe } from '../shared/validation/parse-enum.pipe';
import { Throttle } from '@nestjs/throttler';
import { Marketplace } from '../../../generated/prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SetMarketplaceTagDto } from './dto/set-marketplace-tag.dto';
import { MarketplaceTagsService } from './marketplace-tags.service';

@ApiTags('marketplace')
@Controller('marketplace-tags')
export class MarketplaceTagsController {
  constructor(private readonly service: MarketplaceTagsService) {}

  @Put()
  upsert(@CurrentUser() user: AuthenticatedUser, @Body() dto: SetMarketplaceTagDto) {
    return this.service.upsert(user.userId, dto);
  }

  @Get('providers')
  listProviders() {
    return this.service.listProviders();
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.userId);
  }

  @Post(':marketplace/test')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  test(
    @CurrentUser() user: AuthenticatedUser,
    @Param('marketplace', new ParseEnumPipe(Marketplace)) marketplace: Marketplace,
  ) {
    return this.service.testConnection(user.userId, marketplace);
  }
}
