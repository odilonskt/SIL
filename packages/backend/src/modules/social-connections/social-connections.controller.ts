import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SocialConnectionsService } from './social-connections.service';
import { CreateSocialConnectionDto } from './dto/create-social-connection.dto';

@ApiTags('social-connections')
@Controller('social-connections')
export class SocialConnectionsController {
  constructor(private readonly service: SocialConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todas as conexões sociais do usuário' })
  async list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getByUser(user.userId);
  }

  @Get(':provider')
  @ApiOperation({ summary: 'Listar conexões de um provedor específico' })
  async listByProvider(
    @CurrentUser() user: AuthenticatedUser,
    @Param('provider') provider: string,
  ) {
    return this.service.getByUser(user.userId, provider);
  }

  @Post()
  @ApiOperation({ summary: 'Criar ou atualizar conexão social' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSocialConnectionDto,
  ) {
    return this.service.createOrUpdate(user.userId, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revogar conexão social' })
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.service.delete(user.userId, id);
  }
}
