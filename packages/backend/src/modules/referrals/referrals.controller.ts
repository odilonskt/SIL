import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ValidateReferralDto } from './dto/validate-referral.dto';
import { ReferralsService } from './referrals.service';

@ApiTags('referrals')
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly service: ReferralsService) {}

  // Só o usuário da sessão; nenhum id vem do cliente.
  @Get('me')
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMine(user.userId);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Get('validate')
  validate(@Query() query: ValidateReferralDto) {
    return this.service.validate(query.code);
  }
}
