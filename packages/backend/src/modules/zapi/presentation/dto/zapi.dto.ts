import { Equals, IsBoolean, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { GROUP_ID_PATTERN } from '../../domain/zapi-credential';

const INVALID = 'formato inválido';

export class AcceptZapiConsentDto {
  /** Confirmação explícita ("li e aceito os riscos"): qualquer valor diferente de `true` é recusado. */
  @IsBoolean()
  @Equals(true, { message: 'É preciso aceitar o termo de risco para usar o WhatsApp em grupos' })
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
}
