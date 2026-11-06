import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

// Mesmo teto de texto usado pelo Telegram (#71): protege contra uma
// mensagem gigante chegando direto ao Prisma/aos publishers.
const MAX_MESSAGE_LENGTH = 4096;
// Teto de fan-out por post (#71): defesa contra "uma unidade de quota,
// centenas de envios" — ver design.md da change
// harden-automation-dispatch-claim-and-safety (decisão 7).
const MAX_CONNECTION_IDS = 20;

export class CreateSalesPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_MESSAGE_LENGTH)
  message: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsUUID()
  affiliateLinkId?: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_CONNECTION_IDS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  connectionIds: string[];
}
