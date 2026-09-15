import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { SupportTicketStatus } from '../../../../generated/prisma/enums';

export class RespondTicketDto {
  @IsEnum(SupportTicketStatus)
  status: SupportTicketStatus;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(5000)
  reply?: string;
}
