import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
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
  @Post('terms/notify')
  notifyTermsUpdated(@CurrentUser() admin: AuthenticatedUser) {
    return this.service.notifyTermsUpdated(admin.userId);
  }
}
