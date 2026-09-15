import { IsString, MaxLength, MinLength } from 'class-validator';

export class NotifyStatusDto {
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  message: string;
}
