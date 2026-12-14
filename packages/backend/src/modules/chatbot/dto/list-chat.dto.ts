import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { CHAT_LIST_MAX_PAGE_SIZE } from '../contract/chat-limits';

/** Cursor opaco devolvido pela página anterior; o servidor o valida e rejeita o que não for dele. */
export class ListChatQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CHAT_LIST_MAX_PAGE_SIZE)
  limit: number = 20;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

export class ChatConversationParamDto {
  @IsUUID()
  id!: string;
}
