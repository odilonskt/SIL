import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminMonitoringService } from './admin-monitoring.service';

@ApiTags('admin-monitoring')
@UseGuards(RolesGuard)
@Roles('ADMIN')
@Controller('admin/monitoring')
export class AdminMonitoringController {
  constructor(private readonly service: AdminMonitoringService) {}

  @Get('ai')
  ai() {
    return this.service.getAiSummary();
  }

  @Get('health')
  health() {
    return this.service.getHealth();
  }
}
