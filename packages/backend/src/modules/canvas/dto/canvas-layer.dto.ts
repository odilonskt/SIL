import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  CANVAS_ALIGNS,
  CANVAS_BADGE_TEXT_MAX_LENGTH,
  CANVAS_COLOR_PATTERN,
  CANVAS_FONTS,
  CANVAS_FONT_SIZE_MAX,
  CANVAS_FONT_SIZE_MIN,
  CANVAS_LAYER_TYPES,
  CANVAS_OPACITY_MAX,
  CANVAS_OPACITY_MIN,
  CANVAS_POSITION_MAX,
  CANVAS_POSITION_MIN,
  CANVAS_ROTATION_MAX,
  CANVAS_ROTATION_MIN,
  CANVAS_SIZE_MAX,
  CANVAS_SIZE_MIN,
  CANVAS_TEXT_MAX_LENGTH,
  CANVAS_ZINDEX_MAX,
  CANVAS_ZINDEX_MIN,
  CanvasLayerType,
} from '../canvas.constants';
import { CanvasLayerId, CanvasPlainText } from './canvas-field-validators';

/**
 * Base de toda camada. Um `type` desconhecido cai nesta classe (class-transformer) e é recusado por `@IsIn`.
 */
export class CanvasLayerBaseDto {
  @CanvasLayerId()
  id!: string;

  @IsIn(CANVAS_LAYER_TYPES)
  type!: CanvasLayerType;

  @IsInt()
  @Min(CANVAS_POSITION_MIN)
  @Max(CANVAS_POSITION_MAX)
  x!: number;

  @IsInt()
  @Min(CANVAS_POSITION_MIN)
  @Max(CANVAS_POSITION_MAX)
  y!: number;

  @IsInt()
  @Min(CANVAS_SIZE_MIN)
  @Max(CANVAS_SIZE_MAX)
  width!: number;

  @IsInt()
  @Min(CANVAS_SIZE_MIN)
  @Max(CANVAS_SIZE_MAX)
  height!: number;

  @IsNumber()
  @Min(CANVAS_ROTATION_MIN)
  @Max(CANVAS_ROTATION_MAX)
  rotation!: number;

  @IsNumber()
  @Min(CANVAS_OPACITY_MIN)
  @Max(CANVAS_OPACITY_MAX)
  opacity!: number;

  @IsInt()
  @Min(CANVAS_ZINDEX_MIN)
  @Max(CANVAS_ZINDEX_MAX)
  zIndex!: number;

  @IsBoolean()
  aiGenerated!: boolean;
}

// Imagem e logo só referenciam um upload do próprio usuário; url/src/base64 são propriedades desconhecidas (400).
export class CanvasImageLayerDto extends CanvasLayerBaseDto {
  @IsUUID()
  uploadId!: string;
}

export class CanvasLogoLayerDto extends CanvasLayerBaseDto {
  @IsUUID()
  uploadId!: string;
}

export class CanvasTextLayerDto extends CanvasLayerBaseDto {
  @IsString()
  @Length(1, CANVAS_TEXT_MAX_LENGTH)
  @CanvasPlainText(true) // texto puro; só \n como quebra de linha
  text!: string;

  @IsIn(CANVAS_FONTS)
  fontFamily!: (typeof CANVAS_FONTS)[number];

  @IsInt()
  @Min(CANVAS_FONT_SIZE_MIN)
  @Max(CANVAS_FONT_SIZE_MAX)
  fontSize!: number;

  @Matches(CANVAS_COLOR_PATTERN)
  color!: string;

  @IsIn(CANVAS_ALIGNS)
  align!: (typeof CANVAS_ALIGNS)[number];
}

// fontFamily e fontSize seguem as faixas do texto (decisão registrada em docs/CANVAS_CONTRATO.md).
export class CanvasPriceBadgeLayerDto extends CanvasLayerBaseDto {
  @IsString()
  @Length(1, CANVAS_BADGE_TEXT_MAX_LENGTH)
  @CanvasPlainText(false) // selo de uma linha
  text!: string;

  @Matches(CANVAS_COLOR_PATTERN)
  backgroundColor!: string;

  @Matches(CANVAS_COLOR_PATTERN)
  textColor!: string;

  @IsIn(CANVAS_FONTS)
  fontFamily!: (typeof CANVAS_FONTS)[number];

  @IsInt()
  @Min(CANVAS_FONT_SIZE_MIN)
  @Max(CANVAS_FONT_SIZE_MAX)
  fontSize!: number;
}

export type CanvasLayerDto =
  | CanvasImageLayerDto
  | CanvasLogoLayerDto
  | CanvasTextLayerDto
  | CanvasPriceBadgeLayerDto
  | CanvasLayerBaseDto;
