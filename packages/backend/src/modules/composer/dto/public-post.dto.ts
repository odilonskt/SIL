import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

// Corpo de POST public-api/posts (e /drafts). Sem imageUrl de propósito: a URL viria do modelo.
export class PublicPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(3500)
  message: string;

  @IsUUID()
  affiliateLinkId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  connectionIds: string[];
}
