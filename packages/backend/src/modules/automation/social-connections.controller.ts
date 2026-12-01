import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import {
  CreateSocialConnectionDto,
  UpdateSocialConnectionDto,
} from './dto/create-social-connection.dto';
import { ListSocialConnectionsQueryDto } from './dto/list-social-connections-query.dto';
import { PlanFeatureGuard } from './guards/plan-feature.guard';
import { SocialConnectionsService } from './social-connections.service';

@ApiTags('automation')
@Controller('automation/connections')
export class SocialConnectionsController {
  constructor(private readonly service: SocialConnectionsService) {}

  @UseGuards(PlanFeatureGuard)
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSocialConnectionDto) {
    return this.service.create(user.userId, dto);
  }

  @UseGuards(PlanFeatureGuard)
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: ListSocialConnectionsQueryDto) {
    return this.service.findAll(user.userId, query.platform);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Get('admin')
  findAllForAdmin() {
    return this.service.findAllForAdmin();
  }

  @UseGuards(PlanFeatureGuard)
  @Put(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSocialConnectionDto,
  ) {
    return this.service.update(user.userId, id, dto);
  }

  @UseGuards(PlanFeatureGuard)
  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.remove(user.userId, id);
  }
}
