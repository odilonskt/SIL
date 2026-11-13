import { Transform } from 'class-transformer';
import { normalizeEmailTransform } from '../../shared/mail/normalize-email';
import { IsEmail, IsString } from 'class-validator';

export class LoginDto {
  @Transform(normalizeEmailTransform)
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}
