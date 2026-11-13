import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class EnableTwoFactorDto {
  @IsString()
  @IsNotEmpty()
  code: string;
}

export class DisableTwoFactorDto {
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class VerifyTwoFactorLoginDto {
  // Opcional no corpo: o login social manda o pendingToken só por cookie
  // httpOnly (nunca na URL do redirect); o controller usa o do corpo quando
  // vem (login por senha) e cai pro cookie quando não vem
  // (fix-oauth-account-takeover).
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  pendingToken?: string;

  @IsString()
  @IsNotEmpty()
  code: string;
}
