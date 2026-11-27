import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

// #81: teto de tamanho para entradas livres.
const PRODUCT_URL_MAX_LENGTH = 2048;
export const COMPOSE_MAX_TARGETS = 20;
export const COMPOSE_MODES = ['draft', 'publish', 'schedule'] as const;
export type ComposeMode = (typeof COMPOSE_MODES)[number];

/**
 * `POST /sales-posts/compose` (modo rascunho). Preço NUNCA é campo do corpo: vem só do provider oficial
 * (o ValidationPipe global usa forbidNonWhitelisted, então um `price` enviado é recusado com 400).
 * Destino: exatamente um entre `channelListId` e `targetIds` (ids de conexões do próprio usuário); a
 * regra "um e só um" é do service, que responde 400 com mensagem clara.
 *
 * `mode` (#208): `draft` (padrão) só cria o rascunho; `publish` e `schedule` exigem o header `Idempotency-Key`.
 * `scheduledAt` só vale em `schedule` (janela conferida no service). `confirmDuplicate` confirma o mesmo produto
 * no mesmo canal dentro da janela de dedupe; nunca afeta cadência nem cota.
 */
export class ComposeSalesPostDto {
  // A regra de https e de domínio é do service (mensagem clara em pt-BR e host exato), não do class-validator.
  @IsString()
  @MaxLength(PRODUCT_URL_MAX_LENGTH)
  productUrl: string;

  @IsUUID()
  templateId: string;

  // `null` não vale como ausente: só `undefined` pula a validação (o service também trata null como ausente).
  @ValidateIf((_o, value) => value !== undefined)
  @IsUUID()
  channelListId?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(COMPOSE_MAX_TARGETS)
  @IsUUID('4', { each: true })
  targetIds?: string[];

  @IsOptional()
  @IsIn(COMPOSE_MODES)
  mode?: ComposeMode;

  @IsOptional()
  @IsISO8601({ strict: true })
  scheduledAt?: string;

  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;
}
