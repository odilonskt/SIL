import { IsInt, IsNotEmpty, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class CreateFeedbackDto {
  @IsUUID()
  productId: string;

  // Feedback.rating é Int no Prisma: 3.5 passava no DTO e estourava no banco (500).
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  // Obrigatório: a coluna Feedback.comment é NOT NULL no banco.
  // Aparece público em GET /products/:id: sem teto, um comentário enorme vira abuso de armazenamento (#81).
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  comment: string;
}
