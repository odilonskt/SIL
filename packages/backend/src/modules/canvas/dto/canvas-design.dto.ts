import { Transform } from 'class-transformer';
import {
  Allow,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CANVAS_DESIGN_NAME_MAX_LENGTH,
  CANVAS_FORMAT_NAMES,
  CANVAS_LIST_DEFAULT_PAGE_SIZE,
  CANVAS_LIST_MAX_PAGE,
  CANVAS_LIST_MAX_PAGE_SIZE,
  CanvasFormat,
} from '../canvas.constants';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// `document` é validado por parseCanvasDocument no serviço (erro com code e detalhes); aqui só passa adiante.
export class CreateCanvasDesignDto {
  @Transform(trim)
  @IsString({ message: 'Informe o nome da arte' })
  @IsNotEmpty({ message: 'Informe o nome da arte' })
  @MaxLength(CANVAS_DESIGN_NAME_MAX_LENGTH, { message: 'O nome da arte é longo demais' })
  name: string;

  @Allow()
  document: unknown;
}

export class UpdateCanvasDesignDto {
  // Só undefined é opcional: name null chegaria ao Prisma (coluna obrigatória) e viraria 500.
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: 'Informe o nome da arte' })
  @IsNotEmpty({ message: 'Informe o nome da arte' })
  @MaxLength(CANVAS_DESIGN_NAME_MAX_LENGTH, { message: 'O nome da arte é longo demais' })
  name?: string;

  @Allow()
  document?: unknown;
}

export class ListCanvasDesignsQueryDto {
  @IsOptional()
  @IsIn(CANVAS_FORMAT_NAMES, { message: 'Formato inválido' })
  format?: CanvasFormat;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? Number(value) : value))
  @IsInt({ message: 'Página inválida' })
  @Min(1, { message: 'Página inválida' })
  @Max(CANVAS_LIST_MAX_PAGE, { message: 'Página inválida' })
  page: number = 1;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? Number(value) : value))
  @IsInt({ message: 'Tamanho de página inválido' })
  @Min(1, { message: 'Tamanho de página inválido' })
  @Max(CANVAS_LIST_MAX_PAGE_SIZE, { message: 'Tamanho de página inválido' })
  pageSize: number = CANVAS_LIST_DEFAULT_PAGE_SIZE;
}

export interface CanvasDesignResponse {
  id: string;
  name: string;
  format: CanvasFormat;
  document: unknown;
  createdAt: Date;
  updatedAt: Date;
}

/** Resumo da lista: sem `document` (até 50 x 256 KB por resposta); o documento vem em GET /:id. */
export type CanvasDesignSummary = Omit<CanvasDesignResponse, 'document'>;

export interface CanvasDesignPage {
  items: CanvasDesignSummary[];
  total: number;
  page: number;
  pageSize: number;
}
