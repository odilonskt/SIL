import { IsString, MaxLength, MinLength } from 'class-validator';

export class VerifyEmailDto {
  // JWT do link de verificação (#76). Teto só para não aceitar corpo gigante numa rota pública.
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  token: string;
}
