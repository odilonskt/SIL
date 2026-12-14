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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { CanvasDesignsService } from './canvas-designs.service';
import {
  CanvasDesignPage,
  CanvasDesignResponse,
  CreateCanvasDesignDto,
  ListCanvasDesignsQueryDto,
  UpdateCanvasDesignDto,
} from './dto/canvas-design.dto';

// Criar e duplicar gastam vaga do plano: teto próprio nos dois throttlers (o menor vale; ver app.module.ts).
const WRITE_THROTTLE = {
  default: { limit: 10, ttl: 60_000 },
  'api-key': { limit: 10, ttl: 60_000 },
};

@ApiTags('canvas')
@Controller('canvas/designs')
export class CanvasDesignsController {
  constructor(private readonly service: CanvasDesignsService) {}

  @Post()
  @Throttle(WRITE_THROTTLE)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCanvasDesignDto,
  ): Promise<CanvasDesignResponse> {
    return this.service.create(user.userId, dto);
  }

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCanvasDesignsQueryDto,
  ): Promise<CanvasDesignPage> {
    return this.service.list(user.userId, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CanvasDesignResponse> {
    return this.service.findOne(user.userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCanvasDesignDto,
  ): Promise<CanvasDesignResponse> {
    return this.service.update(user.userId, id, dto);
  }

  @Post(':id/duplicate')
  @Throttle(WRITE_THROTTLE)
  duplicate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CanvasDesignResponse> {
    return this.service.duplicate(user.userId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.service.remove(user.userId, id);
  }
}
