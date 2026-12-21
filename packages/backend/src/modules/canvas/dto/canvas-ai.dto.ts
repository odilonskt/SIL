import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import {
  CANVAS_AI_DEFAULT_VARIATIONS,
  CANVAS_AI_MAX_VARIATIONS,
  CANVAS_FORMAT_NAMES,
  CanvasFormat,
} from '../canvas.constants';

/** POST /canvas/ai/suggest. O produto é conferido no serviço (catálogo aprovado); nada de URL ou texto livre. */
export class SuggestCanvasDto {
  @IsUUID('4', { message: 'Produto inválido' })
  productId: string;

  @IsIn(CANVAS_FORMAT_NAMES, { message: 'Formato inválido' })
  format: CanvasFormat;

  @IsOptional()
  // null e "" voltam ao padrão em vez de virar zero variação (o loop nem rodaria).
  @Transform(({ value }) =>
    value === null || value === ''
      ? CANVAS_AI_DEFAULT_VARIATIONS
      : typeof value === 'string'
        ? Number(value)
        : value,
  )
  @IsInt()
  @Min(1)
  @Max(CANVAS_AI_MAX_VARIATIONS)
  variations: number = CANVAS_AI_DEFAULT_VARIATIONS;
}

export interface CanvasSuggestionResponse {
  variations: Array<{ document: Record<string, unknown> }>;
}
