import { IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';

// #81: bio é texto livre exibido no perfil.
const BIO_MAX_LENGTH = 500;

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(BIO_MAX_LENGTH)
  bio?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[\d\s-]+$/, {
    message: 'Número de telefone inválido',
  })
  phone?: string;

  @IsOptional()
  @IsUrl(
    {},
    {
      message: 'Website deve ser uma URL válida',
    },
  )
  website?: string;
}
