import { IsEmail } from 'class-validator';

export class SubscribeStatusDto {
  @IsEmail()
  email: string;
}
