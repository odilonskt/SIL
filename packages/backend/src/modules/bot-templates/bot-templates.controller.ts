import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { BotTemplatesService } from './application/bot-templates.service';
import {
  ActivateBotTemplateDto,
  CreateBotTemplateDto,
  ListBotTemplatesQueryDto,
  UpdateBotTemplateDto,
} from './dto/bot-template.dto';

/** Bots prontos do cliente (#578). JWT e rate limit vêm dos guards globais. */
@ApiTags('bot-templates')
@Controller('bots/templates')
export class BotTemplatesController {
  constructor(private readonly service: BotTemplatesService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listVisible(user.userId);
  }

  /** Antes de `:id`: senão "usage" seria lido como id e recusado pelo ParseUUIDPipe. */
  @Get('usage')
  usage(@CurrentUser() user: AuthenticatedUser) {
    return this.service.usage(user.userId);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.findVisible(user.userId, id);
  }

  @Post(':id/activate')
  activate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActivateBotTemplateDto,
  ) {
    return this.service.activate(user.userId, id, dto);
  }
}

@ApiTags('admin-bot-templates')
@UseGuards(RolesGuard)
@Roles('ADMIN')
@Controller('admin/bot-templates')
export class AdminBotTemplatesController {
  constructor(private readonly service: BotTemplatesService) {}

  @Get()
  list(@Query() query: ListBotTemplatesQueryDto) {
    return this.service.listAll(query);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBotTemplateDto) {
    return this.service.create(user.userId, dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBotTemplateDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}
