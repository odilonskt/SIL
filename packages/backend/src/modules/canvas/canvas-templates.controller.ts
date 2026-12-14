import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { CanvasTemplatesService } from './canvas-templates.service';
import { CanvasDesignResponse } from './dto/canvas-design.dto';
import {
  CanvasTemplatePage,
  CanvasTemplateResponse,
  ListCanvasTemplatesQueryDto,
  SaveAsTemplateDto,
  UseCanvasTemplateDto,
} from './dto/canvas-template.dto';

// Salvar grava até 256 KB e usar gasta vaga do plano: mesmo teto de escrita de /canvas/designs (o menor dos dois
// throttlers vale; ver app.module.ts).
const WRITE_THROTTLE = {
  default: { limit: 10, ttl: 60_000 },
  'api-key': { limit: 10, ttl: 60_000 },
};

@ApiTags('canvas')
@Controller('canvas')
export class CanvasTemplatesController {
  constructor(private readonly service: CanvasTemplatesService) {}

  @Post('designs/:id/save-as-template')
  @Throttle(WRITE_THROTTLE)
  saveAsTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveAsTemplateDto,
  ): Promise<CanvasTemplateResponse> {
    return this.service.saveAsTemplate(user.userId, id, dto);
  }

  @Get('templates')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCanvasTemplatesQueryDto,
  ): Promise<CanvasTemplatePage> {
    return this.service.list(user.userId, query);
  }

  @Post('templates/:id/use')
  @Throttle(WRITE_THROTTLE)
  use(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UseCanvasTemplateDto,
  ): Promise<CanvasDesignResponse> {
    return this.service.use(user.userId, id, dto);
  }

  @Delete('templates/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.remove(user.userId, id);
  }
}
