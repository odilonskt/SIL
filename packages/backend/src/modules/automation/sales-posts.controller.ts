import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateSalesPostDto } from './dto/create-sales-post.dto';
import { ListAdminLogsQueryDto } from './dto/list-admin-logs-query.dto';
import { ListSalesPostsQueryDto } from './dto/list-sales-posts-query.dto';
import { PlanFeatureGuard } from './guards/plan-feature.guard';
import { SalesPostsService } from './sales-posts.service';

@ApiTags('automation')
@Controller('automation/posts')
export class SalesPostsController {
  constructor(private readonly service: SalesPostsService) {}

  @Public()
  @Get('feed/public')
  getPublicFeed() {
    return this.service.getPublicFeed();
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'ANALYST')
  @Get('admin/logs')
  findAllLogsForAdmin(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAdminLogsQueryDto,
  ) {
    // O e-mail do dono da conexão só vai para ADMIN. O service decide pelo papel atual no banco, a
    // partir do id: o `role` do token pode estar velho.
    return this.service.findAllLogsForAdmin(query.platform, query.status, user.userId);
  }

  @UseGuards(PlanFeatureGuard)
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSalesPostDto) {
    return this.service.create(user.userId, dto);
  }

  @UseGuards(PlanFeatureGuard)
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: ListSalesPostsQueryDto) {
    return this.service.findAll(
      user.userId,
      query.status,
      query.limit,
      query.connectionId,
      query.platform,
    );
  }

  @UseGuards(PlanFeatureGuard)
  @Get(':id')
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.findOne(user.userId, id);
  }

  @UseGuards(PlanFeatureGuard)
  @Patch(':id/approve')
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.approve(user.userId, id);
  }

  // Envio assistido (#176): o dono declara que enviou o destino pelo `wa.me`. Autenticada e com o limite global de
  // taxa (sem @Public nem @SkipThrottle); o service só confirma destino do próprio dono (compare-and-set).
  @UseGuards(PlanFeatureGuard)
  @HttpCode(HttpStatus.OK)
  @Post(':id/targets/:targetId/confirm-sent')
  confirmAssistedSent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('targetId') targetId: string,
  ) {
    return this.service.confirmAssistedSent(user.userId, id, targetId);
  }

  @UseGuards(PlanFeatureGuard)
  @Patch(':id/reject')
  reject(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.reject(user.userId, id);
  }
}
