import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { FindUsersQueryDto } from './dto/find-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@UseGuards(RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // SUPPORT precisa buscar a conta de quem abriu um ticket — leitura só.
  @Roles('ADMIN', 'SUPPORT')
  @Get()
  findAll(@Query() query: FindUsersQueryDto) {
    return this.usersService.findAll(query.page, query.limit, query.search);
  }

  // Mudar role/isActive é ação de administração, não de suporte.
  @Roles('ADMIN')
  @Patch(':id')
  update(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(admin.userId, id, dto);
  }
}
