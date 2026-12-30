import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import {
  PUBLICATION_PACK_OFFER_IDS,
  PublicationPackOfferId,
} from '../../domain/publication-pack-offer';

/**
 * O cliente escolhe só a oferta (BR-PAY-021). Quantidade, validade, preço e moeda vêm do servidor
 * (`domain/publication-pack-offer.ts`); com `forbidNonWhitelisted` global, qualquer outro campo
 * (`quantity`, `amount`, `userId`...) é recusado com 400.
 */
export class CreatePublicationPackCheckoutDto {
  @ApiProperty({ enum: PUBLICATION_PACK_OFFER_IDS, example: 'pack_250_12m' })
  @IsIn(PUBLICATION_PACK_OFFER_IDS)
  offerId: PublicationPackOfferId;
}
