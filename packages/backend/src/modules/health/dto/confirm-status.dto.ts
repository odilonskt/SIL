import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ConfirmStatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  token: string;
}
