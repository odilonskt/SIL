import { IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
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
