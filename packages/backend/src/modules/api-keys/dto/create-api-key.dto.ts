import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateApiKeyDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  // Só na criação: para mudar o nível, a pessoa cria outra chave.
  @IsOptional()
  @IsIn(['NONE', 'DRAFT', 'PUBLISH'])
  writeAccess?: 'NONE' | 'DRAFT' | 'PUBLISH';
}
