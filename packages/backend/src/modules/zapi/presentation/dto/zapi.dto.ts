import {
  Equals,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { GROUP_ID_PATTERN } from '../../domain/zapi-credential';

const INVALID = 'formato inválido';

export class AcceptZapiConsentDto {
  /** Confirmação explícita ("li e aceito os riscos"): qualquer valor diferente de `true` é recusado. */
  @IsBoolean()
  @Equals(true, { message: 'É preciso aceitar o termo de risco para usar a Z-API' })
  acceptRisks: boolean;
}

export class CreateZapiConnectionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @IsString()
  @Matches(GROUP_ID_PATTERN, { message: `groupId: ${INVALID}` })
  groupId: string;

  /** Legado: o sistema agora confere admin e só-admin-fala no WhatsApp; estes campos são ignorados. */
  @IsOptional()
  @IsBoolean()
  botIsAdmin?: boolean;

  @IsOptional()
  @IsBoolean()
  adminOnlyMessages?: boolean;
}
