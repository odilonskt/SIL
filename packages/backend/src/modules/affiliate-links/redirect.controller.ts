import { Controller, Get, Ip, Param, Headers, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { AffiliateLinksService } from './affiliate-links.service';

@ApiTags('affiliate-links')
@Public()
@Controller('r')
export class RedirectController {
  constructor(private readonly service: AffiliateLinksService) {}

  @Get(':id')
  async redirect(
    @Param('id') id: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
    @Res() res: Response,
  ) {
    const target = await this.service.registerClickAndGetTarget(
      id,
      ip,
      userAgent,
    );
    return res.redirect(302, target);
  }
}
