import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { GetActivityQueryDto } from './dto/get-activity-query.dto';
import { ActivityService } from './activity.service';

@ApiTags('activity')
@Controller('activity')
export class ActivityController {
  constructor(private readonly service: ActivityService) {}

  @Get('me')
  getMyActivity(@CurrentUser() user: AuthenticatedUser, @Query() query: GetActivityQueryDto) {
    return this.service.getRecentActivity(user.userId, query.page, query.limit);
  }
}
