import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateContentTemplateDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  body: string;
}

export class UpdateContentTemplateDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  body?: string;
}
