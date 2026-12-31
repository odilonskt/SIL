import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  OFFER_CARD_FORMATS,
  OFFER_CARD_THEMES,
  OfferCardFormat,
  OfferCardTheme,
} from '../../canvas/offer-card.service';

// #81: teto de tamanho para entradas livres.
const PRODUCT_URL_MAX_LENGTH = 2048;
const COMPOSE_TEXT_MAX_LENGTH = 4000;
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

  // No máximo um entre `templateId` e `text` (a regra é do service); sem os dois, o modelo é automático.
  @ValidateIf((_o, value) => value !== undefined)
  @IsUUID()
  templateId?: string;

  /** Texto pronto (gerado em `/sales-posts/generate` e revisado): vai como está, com o link de afiliado garantido. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(COMPOSE_TEXT_MAX_LENGTH)
  text?: string;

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

  /** Trocar a foto da loja por um cartão desenhado com os dados oficiais (#177). */
  @IsOptional()
  @IsIn(OFFER_CARD_FORMATS)
  card?: OfferCardFormat;

  @IsOptional()
  @IsIn(OFFER_CARD_THEMES)
  cardTheme?: OfferCardTheme;

  /** Nome ou @ escrito no cartão. */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^[^\p{Cc}]*$/u, { message: 'O nome do cartão não aceita quebra de linha' })
  cardHandle?: string;
}

export class GenerateSalesPostDto {
  @IsString()
  @MaxLength(PRODUCT_URL_MAX_LENGTH)
  productUrl: string;
}
