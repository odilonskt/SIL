import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { FindFeedbackQueryDto } from './dto/find-feedback-query.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';
import { FeedbackService } from './feedback.service';

@ApiTags('feedback')
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  @Post()
  create(@Body() createFeedbackDto: CreateFeedbackDto, @CurrentUser() user: AuthenticatedUser) {
    return this.feedbackService.create(user.userId, createFeedbackDto);
  }

  @Get()
  findAll(@Query() query: FindFeedbackQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.feedbackService.findAll(
      user.userId,
      query.page,
      query.limit,
      query.productId,
      query.mine ? user.userId : undefined,
    );
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.feedbackService.findOne(id);
  }

  @Post(':id/like')
  toggleLike(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.feedbackService.toggleLike(user.userId, id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateFeedbackDto: UpdateFeedbackDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.feedbackService.update(id, user.userId, updateFeedbackDto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.feedbackService.remove(id, user.userId);
  }
}
