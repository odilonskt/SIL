import { Equals, IsBoolean, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import {
  CLIENT_TOKEN_PATTERN,
  GROUP_ID_PATTERN,
  INSTANCE_ID_PATTERN,
} from '../../domain/zapi-credential';

const INVALID = 'formato inválido';

export class AcceptZapiConsentDto {
  /** Confirmação explícita ("li e aceito os riscos"): qualquer valor diferente de `true` é recusado. */
  @IsBoolean()
  @Equals(true, { message: 'É preciso aceitar o termo de risco para usar a Z-API' })
  acceptRisks: boolean;
}

export class ZapiInstanceDto {
  @IsString()
  @Matches(INSTANCE_ID_PATTERN, { message: `instanceId: ${INVALID}` })
  instanceId: string;

  @IsString()
  @Matches(INSTANCE_ID_PATTERN, { message: `token: ${INVALID}` })
  token: string;

  @IsString()
  @Matches(CLIENT_TOKEN_PATTERN, { message: `clientToken: ${INVALID}` })
  clientToken: string;
}

export class CreateZapiConnectionDto extends ZapiInstanceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @IsString()
  @Matches(GROUP_ID_PATTERN, { message: `groupId: ${INVALID} (ex.: 120363019502650977-group)` })
  groupId: string;
}
