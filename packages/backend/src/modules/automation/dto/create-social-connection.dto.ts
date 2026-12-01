import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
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

  // Só o envio assistido do WhatsApp (#176) dispensa a credencial: não chama API. Para ele o service ignora o que vier
  // e grava `{}`. Toda outra plataforma continua exigindo.
  @ValidateIf((dto: CreateSocialConnectionDto) => dto.platform !== 'WHATSAPP_ASSISTED')
  @IsString()
  @IsNotEmpty()
  @MaxLength(CREDENTIAL_MAX_LENGTH)
  credential?: string;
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
