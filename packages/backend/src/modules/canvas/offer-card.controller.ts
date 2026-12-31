import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { OfferCardService } from './offer-card.service';

@ApiTags('canvas')
@Controller('offer-cards')
export class OfferCardController {
  constructor(private readonly service: OfferCardService) {}

  // Pública porque quem busca é o Telegram, o Discord etc.; a assinatura é a autorização. Segue o limite global.
  @Public()
  @Get()
  async file(
    @Query('d') payload: unknown,
    @Query('s') signature: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const png = await this.service.open(payload, signature);
    res.set({
      'Content-Type': 'image/png',
      'Content-Length': String(png.length),
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'public, max-age=86400',
    });
    return new StreamableFile(png);
  }
}
