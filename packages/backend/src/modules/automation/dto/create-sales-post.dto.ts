import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
} from 'class-validator';

// Limites do corpo HTTP (#71), não regras de plano. A mensagem segue o maior limite de canal hoje (Telegram e
// Discord, 4096), o mesmo do corpo de template; o teto de canais evita fan-out ilimitado numa só requisição.
const MESSAGE_MAX_LENGTH = 4096;
const IMAGE_URL_MAX_LENGTH = 2048;
const CONNECTION_IDS_MAX_SIZE = 50;

export class CreateSalesPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MESSAGE_MAX_LENGTH)
  message: string;

  // Sai no feed público e vai para os canais: só https (igual à imagem de produto).
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(IMAGE_URL_MAX_LENGTH)
  imageUrl?: string;

  @IsOptional()
  @IsUUID()
  affiliateLinkId?: string;

  // IDs repetidos faziam o findMany devolver menos linhas e a API responder um 404 enganoso.
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(CONNECTION_IDS_MAX_SIZE)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  connectionIds: string[];
}
