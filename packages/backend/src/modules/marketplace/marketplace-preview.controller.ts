import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PreviewProductDto } from './dto/preview-product.dto';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';

@ApiTags('marketplace')
@Controller('marketplace/preview')
export class MarketplacePreviewController {
  constructor(private readonly registry: MarketplaceProviderRegistry) {}

  @Post()
  preview(@Body() dto: PreviewProductDto) {
    return this.registry
      .resolve(dto.marketplace)
      .validateProductUrl(dto.productUrl);
  }
}
