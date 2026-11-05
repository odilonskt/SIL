import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { IsExactlyOneChannelTarget } from './exactly-one-channel-target.decorator';

// #81: teto curto de propósito — assinatura é um rodapé, não o corpo do post.
const SIGNATURE_BODY_MAX_LENGTH = 300;

export class CreateChannelSignatureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SIGNATURE_BODY_MAX_LENGTH)
  body: string;

  // Exatamente um dos dois (nunca @IsOptional()/@ValidateIf() aqui — ver
  // #351, QA regression, em exactly-one-channel-target.decorator.ts): o
  // decorator único cobre presença E formato dos dois campos.
  @IsExactlyOneChannelTarget()
  connectionId?: string;

  platform?: SocialPlatform;
}

export class UpdateChannelSignatureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SIGNATURE_BODY_MAX_LENGTH)
  body: string;
}
