import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';

// Tetos de entrada (#71): label é só um rótulo de exibição; credential é um
// JSON serializado (token/webhook/chave), cabe folgado em 8192 chars pra
// qualquer um dos 11 publishers sem acomodar um payload arbitrariamente
// grande.
const MAX_LABEL_LENGTH = 100;
const MAX_CREDENTIAL_LENGTH = 8192;

export class CreateSocialConnectionDto {
  @IsEnum(SocialPlatform)
  platform: SocialPlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_LABEL_LENGTH)
  label: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CREDENTIAL_LENGTH)
  credential: string;
}

export class UpdateSocialConnectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_LABEL_LENGTH)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_CREDENTIAL_LENGTH)
  credential?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
