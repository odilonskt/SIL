import { IsString, IsIn, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class TelegramCredentialDto {
  @IsString()
  botToken: string;

  @IsString()
  chatId: string;
}

export class DiscordCredentialDto {
  @IsString()
  webhookUrl: string;
}

export class CreateSocialConnectionDto {
  @IsString()
  @IsIn(['telegram', 'discord'])
  provider: string;

  @ValidateNested()
  @Type(() => Object)
  credential: Record<string, unknown>;
}
