import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AutomationPipelineService } from './automation-pipeline.service';

@ApiTags('automation')
@Controller('automation/pipeline-summary')
export class AutomationPipelineController {
  constructor(private readonly service: AutomationPipelineService) {}

  @Get()
  getSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getSummary(user.userId);
  }
}
