import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';

export class CreateSocialConnectionDto {
  @IsEnum(SocialPlatform)
  platform: SocialPlatform;

  @IsString()
  @IsNotEmpty()
  label: string;

  @IsString()
  @IsNotEmpty()
  credential: string;
}

export class UpdateSocialConnectionDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  credential?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
