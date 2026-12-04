import { IsIn, IsInt, IsNotEmpty, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { SUPPORTED_AI_LOCALES, SupportedAiLocale } from '../utils/ai-locales';

const SOCIAL_PLATFORMS = Object.values(SocialPlatform);

// Lista fechada: o tom vai no system prompt, então nunca texto livre do usuário.
export const AI_TONES = [
  'descontraído',
  'profissional',
  'urgente',
  'entusiasmado',
  'informativo',
] as const;
export type AiTone = (typeof AI_TONES)[number];

export class GenerateAiCopyDto {
  @IsUUID()
  @IsNotEmpty()
  productId: string;

  @IsIn(SOCIAL_PLATFORMS)
  channel: SocialPlatform;

  @IsIn(SUPPORTED_AI_LOCALES)
  locale: SupportedAiLocale;

  @IsOptional()
  @IsIn(AI_TONES)
  tone?: AiTone;

  @IsInt()
  @Min(1)
  @Max(3)
  variations: number;
}
