import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';

// A credencial é um JSON pequeno (tokens, chaves, URL de webhook): o teto só impede armazenar texto arbitrário (#71).
const LABEL_MAX_LENGTH = 100;
const CREDENTIAL_MAX_LENGTH = 4096;

export class CreateSocialConnectionDto {
  @IsEnum(SocialPlatform)
  platform: SocialPlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(LABEL_MAX_LENGTH)
  label: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(CREDENTIAL_MAX_LENGTH)
  credential: string;
}

export class UpdateSocialConnectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(LABEL_MAX_LENGTH)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(CREDENTIAL_MAX_LENGTH)
  credential?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
