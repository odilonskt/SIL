import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AffiliateLinksService } from './affiliate-links.service';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';

@ApiTags('affiliate-links')
@Controller('affiliate-links')
export class AffiliateLinksController {
  constructor(private readonly service: AffiliateLinksService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAffiliateLinkDto,
  ) {
    return this.service.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.userId);
  }
}
