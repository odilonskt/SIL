import { Transform } from 'class-transformer';
import { normalizeEmailTransform } from '../../shared/mail/normalize-email';
import { IsEmail } from 'class-validator';

export class ForgotPasswordDto {
  @Transform(normalizeEmailTransform)
  @IsEmail()
  email: string;
}
