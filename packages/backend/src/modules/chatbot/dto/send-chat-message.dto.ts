import { IsOptional, IsString, IsUUID, MaxLength, MinLength, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { CHAT_MAX_MESSAGE_LENGTH } from '../contract/chat-limits';

/** O cliente envia só texto e conversa; papel, fontes, data e userId são do servidor (BR-CHAT-001/003). */
export class SendChatMessageDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(CHAT_MAX_MESSAGE_LENGTH)
  @Matches(/\S/)
  text!: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;
}
