import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { REFERRAL_CODE_REGEX } from '../../referrals/referral-code.util';

// #81: o nome aparece como autor de feedbacks públicos.
const NAME_MAX_LENGTH = 100;

export class RegisterDto {
  @IsString()
  @MinLength(2)
  @MaxLength(NAME_MAX_LENGTH)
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
