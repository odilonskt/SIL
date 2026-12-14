import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { CanvasUploadsService } from './canvas-uploads.service';
import { CANVAS_UPLOAD_MAX_BYTES } from './canvas.constants';
import {
  CanvasUploadResponse,
  CanvasUploadUrlResponse,
  CreateCanvasUploadDto,
} from './dto/canvas-upload.dto';

// Menor dos dois throttlers vale (ver app.module.ts): teto próprio nos dois nomes.
const UPLOAD_THROTTLE = {
  default: { limit: 10, ttl: 60_000 },
  'api-key': { limit: 10, ttl: 60_000 },
};
const FILE_THROTTLE = {
  default: { limit: 120, ttl: 60_000 },
  'api-key': { limit: 120, ttl: 60_000 },
};

@ApiTags('canvas')
@Controller('canvas/uploads')
export class CanvasUploadsController {
  constructor(private readonly service: CanvasUploadsService) {}

  @Post()
  @Throttle(UPLOAD_THROTTLE)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      // Só o arquivo e rightsConfirmed ("true") são esperados: o resto é recusado já no parser.
      limits: {
        fileSize: CANVAS_UPLOAD_MAX_BYTES,
        files: 1,
        fields: 2,
        parts: 3,
        fieldSize: 16,
        fieldNameSize: 32,
      },
    }),
  )
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() _dto: CreateCanvasUploadDto,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<CanvasUploadResponse> {
    if (!file) throw new BadRequestException('Envie uma imagem no campo "file"');
    return this.service.create(user.userId, file.buffer);
  }

  @Get(':id/url')
  getUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CanvasUploadUrlResponse> {
    return this.service.getUrl(user.userId, id);
  }

  // Pública só com assinatura: o <img> do front (outra origem) não manda Authorization.
  @Public()
  @Throttle(FILE_THROTTLE)
  @Get(':id/file')
  async file(
    @Param('id') id: string,
    @Query('expires') expires: unknown,
    @Query('signature') signature: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const f = await this.service.openFile(id, expires, signature);
    res.set({
      'Content-Type': f.mimeType,
      'Content-Length': String(f.sizeBytes),
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `inline; filename="imagem.${f.extension}"`,
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': `private, max-age=${f.remainingSeconds}`,
    });
    return new StreamableFile(f.stream);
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
