import { Controller, Get, Param, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { CanvasExportsService } from './canvas-exports.service';
import { CanvasExportCreated, CanvasExportResponse } from './dto/canvas-export.dto';

// O render é CPU pesada: mesmo teto de escrita das artes (o menor dos dois throttlers vale; ver app.module.ts).
const EXPORT_THROTTLE = {
  default: { limit: 10, ttl: 60_000 },
  'api-key': { limit: 10, ttl: 60_000 },
};
const FILE_THROTTLE = {
  default: { limit: 120, ttl: 60_000 },
  'api-key': { limit: 120, ttl: 60_000 },
};

@ApiTags('canvas')
@Controller('canvas')
export class CanvasExportsController {
  constructor(private readonly service: CanvasExportsService) {}

  // 202 quando enfileira; 200 quando já havia um pedido em andamento para a mesma arte (devolve o mesmo).
  @Post('designs/:id/export')
  @Throttle(EXPORT_THROTTLE)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CanvasExportCreated> {
    const { created, ...body } = await this.service.create(user.userId, id);
    res.status(created ? 202 : 200);
    return body;
  }

  @Get('exports/:id')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CanvasExportResponse> {
    return this.service.get(user.userId, id);
  }

  // Pública só com assinatura: o download do front (outra origem) não manda Authorization.
  @Public()
  @Throttle(FILE_THROTTLE)
  @Get('exports/:id/file')
  async file(
    @Param('id') id: string,
    @Query('expires') expires: unknown,
    @Query('signature') signature: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const f = await this.service.openFile(id, expires, signature);
    res.set({
      'Content-Type': 'image/png',
      'Content-Length': String(f.sizeBytes),
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'attachment; filename="arte.png"',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': `private, max-age=${f.remainingSeconds}`,
    });
    return new StreamableFile(f.stream);
  }
}
