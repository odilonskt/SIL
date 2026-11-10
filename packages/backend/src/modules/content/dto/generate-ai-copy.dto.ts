import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { SUPPORTED_AI_LOCALES, SupportedAiLocale } from '../utils/ai-locales';

const SOCIAL_PLATFORMS = Object.values(SocialPlatform);

export class GenerateAiCopyDto {
  @IsUUID()
  @IsNotEmpty()
  productId: string;

  @IsIn(SOCIAL_PLATFORMS)
  channel: SocialPlatform;

  @IsIn(SUPPORTED_AI_LOCALES)
  locale: SupportedAiLocale;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  tone?: string;

  @IsInt()
  @Min(1)
  @Max(3)
  variations: number;
}
