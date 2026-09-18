import { IsNotEmpty, IsUUID } from 'class-validator';

export class GenerateAiCopyDto {
  @IsUUID()
  @IsNotEmpty()
  productId: string;
}
