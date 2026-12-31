import { Allow, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { IsExactlyOneChannelTarget } from './exactly-one-channel-target.decorator';

// #81: teto curto de propósito — assinatura é um rodapé, não o corpo do post.
const SIGNATURE_BODY_MAX_LENGTH = 300;

export class CreateChannelSignatureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SIGNATURE_BODY_MAX_LENGTH)
  body: string;

  // Formato (https, credencial, formatação) é validado no serviço, com mensagem em pt-BR.
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'Nome da marca: máximo de 60 caracteres' })
  brandName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Link da marca: máximo de 200 caracteres' })
  brandLink?: string | null;

  // Exatamente um dos dois (nunca @IsOptional()/@ValidateIf() aqui — ver
  // #351, QA regression, em exactly-one-channel-target.decorator.ts): o
  // decorator único cobre presença E formato dos dois campos.
  @IsExactlyOneChannelTarget()
  connectionId?: string;

  @Allow() // libera no `whitelist`; a validação é a do decorator acima
  platform?: SocialPlatform;
}

export class UpdateChannelSignatureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SIGNATURE_BODY_MAX_LENGTH)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'Nome da marca: máximo de 60 caracteres' })
  brandName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Link da marca: máximo de 200 caracteres' })
  brandLink?: string | null;
}
