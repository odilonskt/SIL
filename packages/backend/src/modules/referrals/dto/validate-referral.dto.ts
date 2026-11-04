import { IsString, Matches } from 'class-validator';
import { REFERRAL_CODE_REGEX } from '../referral-code.util';

export class ValidateReferralDto {
  @IsString()
  @Matches(REFERRAL_CODE_REGEX)
  code: string;
}
