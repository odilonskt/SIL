import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateSalesPostDto } from './dto/create-sales-post.dto';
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

  @UseGuards(PlanFeatureGuard)
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSalesPostDto,
  ) {
    return this.service.create(user.userId, dto);
  }

  @UseGuards(PlanFeatureGuard)
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.userId);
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

  @UseGuards(PlanFeatureGuard)
  @Patch(':id/reject')
  reject(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.reject(user.userId, id);
  }
}
