import { Transform } from 'class-transformer';
import { normalizeEmailTransform } from '../../shared/mail/normalize-email';
import { IsEmail, IsString, MaxLength } from 'class-validator';
import { PASSWORD_MAX_LENGTH } from './password-policy';

export class LoginDto {
  @Transform(normalizeEmailTransform)
  @IsEmail()
  email: string;

  // Só o teto (ver password-policy.ts): senhas antigas e curtas continuam entrando.
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}
