import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Marketplace } from '../../../../../generated/prisma/client';
import { GROUP_ID_PATTERN } from '../../domain/group-id';

// Limites do corpo HTTP, não regras de plano: impedem lista gigante numa requisição só.
const NAME_MAX = 100;
const KEYWORD_MAX = 60;
const URL_MAX = 2048;

export class MonitorSourceDto {
  @IsIn(['WHATSAPP_GROUP', 'PAGE_SCAN'])
  kind: 'WHATSAPP_GROUP' | 'PAGE_SCAN';

  /** Id do grupo (`…@g.us`). Só para `WHATSAPP_GROUP`. */
  @ValidateIf((o: MonitorSourceDto) => o.kind === 'WHATSAPP_GROUP')
  @IsString()
  @Matches(GROUP_ID_PATTERN, { message: 'groupId: formato inválido' })
  groupId?: string;

  /** Página de LISTAGEM (blog de ofertas, RSS, sitemap). Só `https`, só para `PAGE_SCAN`. */
  @ValidateIf((o: MonitorSourceDto) => o.kind === 'PAGE_SCAN')
  @IsString()
  @MaxLength(URL_MAX)
  @Matches(/^https:\/\//i, { message: 'url: só https' })
  url?: string;
}

export class CreateMonitorDto {
  /** Aceite dos riscos deste monitor. O serviço recusa a criação sem `true`. */
  @IsOptional()
  @IsBoolean()
  acceptedRisk?: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name: string;

  @IsUUID()
  destinationConnectionId: string;

  /** O piso real (anti-banimento) é decidido no servidor: veja `GET /monitors/limits`. */
  @IsInt()
  @Min(60)
  @Max(86_400)
  intervalSeconds: number;

  @IsInt()
  @Min(0)
  @Max(23)
  windowStartHour: number;

  @IsInt()
  @Min(0)
  @Max(23)
  windowEndHour: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(95)
  minDiscountPct?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(KEYWORD_MAX, { each: true })
  keywords?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsIn(Object.values(Marketplace), { each: true })
  stores?: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => MonitorSourceDto)
  sources: MonitorSourceDto[];
}
