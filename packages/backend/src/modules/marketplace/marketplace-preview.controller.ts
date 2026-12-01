import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PreviewProductDto } from './dto/preview-product.dto';
import { MarketplacePreviewService } from './marketplace-preview.service';

@ApiTags('marketplace')
@Controller('marketplace/preview')
export class MarketplacePreviewController {
  constructor(private readonly previewService: MarketplacePreviewService) {}

  // Consome credenciais da plataforma (#79): por IP, os dois throttlers ficam bem abaixo do
  // padrão; por usuário, plano e cota mensal ficam no PlanAccessService.
  @Throttle({
    default: { limit: 20, ttl: 60000 },
    'api-key': { limit: 20, ttl: 60000 },
  })
  @Post()
  preview(@CurrentUser() user: AuthenticatedUser, @Body() dto: PreviewProductDto) {
    return this.previewService.preview(user.userId, dto.marketplace, dto.productUrl);
  }
}
