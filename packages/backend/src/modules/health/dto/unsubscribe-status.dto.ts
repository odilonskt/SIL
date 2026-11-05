import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UnsubscribeStatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  token: string;
}
