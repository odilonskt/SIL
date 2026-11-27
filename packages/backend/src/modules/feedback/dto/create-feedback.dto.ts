import { IsInt, IsNotEmpty, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

// #81/#87: Feedback.rating é Int no banco e o comentário é exibido publicamente.
const COMMENT_MAX_LENGTH = 2000;

export class CreateFeedbackDto {
  @IsUUID()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  // Obrigatório: a coluna Feedback.comment é NOT NULL no banco.
  @IsString()
  @IsNotEmpty()
  @MaxLength(COMMENT_MAX_LENGTH)
  comment: string;
}
