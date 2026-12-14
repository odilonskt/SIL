import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CANVAS_DESIGN_NAME_MAX_LENGTH,
  CANVAS_FORMAT_NAMES,
  CANVAS_LIST_MAX_PAGE,
  CANVAS_TEMPLATES_DEFAULT_PAGE_SIZE,
  CANVAS_TEMPLATES_MAX_PAGE_SIZE,
  CanvasFormat,
} from '../canvas.constants';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** POST /canvas/designs/:id/save-as-template. Sem nome, o modelo leva o nome da arte. */
export class SaveAsTemplateDto {
  // Só undefined é opcional: name null chegaria ao Prisma (coluna obrigatória) e viraria 500.
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString({ message: 'Informe o nome do modelo' })
  @IsNotEmpty({ message: 'Informe o nome do modelo' })
  @MaxLength(CANVAS_DESIGN_NAME_MAX_LENGTH, { message: 'O nome do modelo é longo demais' })
  name?: string;
}

/** POST /canvas/templates/:id/use. O produto vem do corpo e é conferido no serviço (catálogo aprovado). */
export class UseCanvasTemplateDto {
  @IsUUID('4', { message: 'Produto inválido' })
  productId: string;
}

export class ListCanvasTemplatesQueryDto {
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
  @Max(CANVAS_TEMPLATES_MAX_PAGE_SIZE, { message: 'Tamanho de página inválido' })
  pageSize: number = CANVAS_TEMPLATES_DEFAULT_PAGE_SIZE;
}

/** Modelo do usuário. userId, thumbnailKey e storage nunca saem. */
export interface CanvasTemplateResponse {
  id: string;
  name: string;
  format: CanvasFormat;
  document: unknown;
  isTemplate: true;
  createdAt: Date;
  updatedAt: Date;
}

/** A galeria mostra a prévia, então a lista leva o documento (por isso a página é menor que a de artes). */
export type CanvasTemplateListItem = Omit<CanvasTemplateResponse, 'isTemplate'>;

export interface CanvasTemplatePage {
  items: CanvasTemplateListItem[];
  total: number;
  page: number;
  pageSize: number;
}
