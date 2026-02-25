import { IsOptional, IsString, IsUrl, Matches } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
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

  @IsOptional()
  @IsString()
  imageUrl?: string;
}
