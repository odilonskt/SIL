import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

// #81: toda @MaxLength aqui é deliberada — texto livre nunca entra sem teto.
const NAME_MAX_LENGTH = 100;
const BODY_MAX_LENGTH = 4096; // maior limite de canal hoje (Telegram/Discord/VK/SaaS feed)

export class CreateContentTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX_LENGTH)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(BODY_MAX_LENGTH)
  body: string;
}

export class UpdateContentTemplateDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(BODY_MAX_LENGTH)
  body?: string;
}
