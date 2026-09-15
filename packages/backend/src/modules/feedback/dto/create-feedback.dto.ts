import { IsNotEmpty, IsNumber, IsString, IsUUID, Max, Min } from 'class-validator';

export class CreateFeedbackDto {
  @IsUUID()
  productId: string;

  @IsNumber()
  @Min(1)
  @Max(5)
  rating: number;

  // Obrigatório: a coluna Feedback.comment é NOT NULL no banco.
  @IsString()
  @IsNotEmpty()
  comment: string;
}
