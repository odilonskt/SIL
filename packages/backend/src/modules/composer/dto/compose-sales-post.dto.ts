import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

// #81: teto de tamanho para entradas livres.
const PRODUCT_URL_MAX_LENGTH = 2048;
export const COMPOSE_MAX_TARGETS = 20;

/**
 * `POST /sales-posts/compose` (modo rascunho). Preço NUNCA é campo do corpo: vem só do provider oficial
 * (o ValidationPipe global usa forbidNonWhitelisted, então um `price` enviado é recusado com 400).
 * Destino: exatamente um entre `channelListId` e `targetIds` (ids de conexões do próprio usuário); a
 * regra "um e só um" é do service, que responde 400 com mensagem clara.
 */
export class ComposeSalesPostDto {
  // A regra de https e de domínio é do service (mensagem clara em pt-BR e host exato), não do class-validator.
  @IsString()
  @MaxLength(PRODUCT_URL_MAX_LENGTH)
  productUrl: string;

  @IsUUID()
  templateId: string;

  @IsOptional()
  @IsUUID()
  channelListId?: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(COMPOSE_MAX_TARGETS)
  @IsUUID('4', { each: true })
  targetIds?: string[];
}
