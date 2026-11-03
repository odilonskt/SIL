import { IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { REFERRAL_CODE_REGEX } from '../../referrals/referral-code.util';

export class RegisterDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsOptional()
  @IsString()
  @Matches(REFERRAL_CODE_REGEX)
  ref?: string;
}
