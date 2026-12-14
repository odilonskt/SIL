import { IsString, MaxLength, MinLength } from 'class-validator';

export class ConfirmOAuthLinkDto {
  // Token hex de 32 bytes (64 caracteres) enviado por e-mail. Teto só para não aceitar corpo gigante numa rota pública.
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  token: string;
}
