import { Controller, Get, Headers, Ip, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AdminCustomersService, CustomerList, CustomerMetrics } from './admin-customers.service';
import { CustomersListQueryDto, CustomersMetricsQueryDto } from './dto/customers-query.dto';

// Tetos nos dois throttlers (default e api-key): BR-ADM-002.
const ADMIN_THROTTLE = {
  default: { limit: 30, ttl: 60000 },
  'api-key': { limit: 30, ttl: 60000 },
};

@ApiTags('admin')
@UseGuards(RolesGuard)
@Throttle(ADMIN_THROTTLE)
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(private readonly service: AdminCustomersService) {}

  @Roles('ADMIN')
  @Get('metrics')
  metrics(
    @CurrentUser() admin: AuthenticatedUser,
    @Query() query: CustomersMetricsQueryDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ): Promise<CustomerMetrics> {
    return this.service.getMetrics(admin.userId, query.period, { ip, userAgent });
  }

  @Roles('ADMIN')
  @Get()
  list(
    @CurrentUser() admin: AuthenticatedUser,
    @Query() query: CustomersListQueryDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ): Promise<CustomerList> {
    return this.service.list(admin.userId, query, { ip, userAgent });
  }
}
