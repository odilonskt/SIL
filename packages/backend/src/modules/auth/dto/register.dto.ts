import { Transform } from 'class-transformer';
import { normalizeEmailTransform } from '../../shared/mail/normalize-email';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { REFERRAL_CODE_REGEX } from '../../referrals/referral-code.util';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password-policy';

export class RegisterDto {
  // O nome aparece como autor de feedback (#81).
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @Transform(normalizeEmailTransform)
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;

  @IsOptional()
  @IsString()
  @Matches(REFERRAL_CODE_REGEX)
  ref?: string;
}
