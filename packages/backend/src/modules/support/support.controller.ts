import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';
import { RespondTicketDto } from './dto/respond-ticket.dto';
import { SupportService } from './support.service';

@ApiTags('support')
@Controller('support/tickets')
export class SupportController {
  constructor(private readonly service: SupportService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSupportTicketDto) {
    return this.service.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.userId);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPPORT')
  @Get('admin')
  findAllForAdmin(@Query('status') status?: 'OPEN' | 'IN_PROGRESS' | 'CLOSED') {
    return this.service.findAllForAdmin(status);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPPORT')
  @Patch('admin/:id')
  respond(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondTicketDto,
  ) {
    return this.service.respond(admin.userId, id, dto);
  }
}
