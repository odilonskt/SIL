import { Transform, plainToInstance } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  ValidateNested,
  registerDecorator,
  ValidationArguments,
} from 'class-validator';
import {
  CANVAS_DOCUMENT_VERSION,
  CANVAS_FORMATS,
  CANVAS_FORMAT_NAMES,
  CANVAS_MAX_DOCUMENT_BYTES,
  CANVAS_MAX_LAYERS,
  CanvasFormat,
} from '../canvas.constants';
import {
  CanvasImageLayerDto,
  CanvasLayerBaseDto,
  CanvasLayerDto,
  CanvasLogoLayerDto,
  CanvasPriceBadgeLayerDto,
  CanvasTextLayerDto,
} from './canvas-layer.dto';

const LAYER_CLASSES: Readonly<Record<string, new () => CanvasLayerBaseDto>> = {
  image: CanvasImageLayerDto,
  logo: CanvasLogoLayerDto,
  text: CanvasTextLayerDto,
  price_badge: CanvasPriceBadgeLayerDto,
};

// Discriminador manual: o do class-transformer lança TypeError com null no array (500 no pipe global). Elemento que
// não é objeto simples passa como está e o @IsObject({ each: true }) o recusa com 400.
function toLayerInstances(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((item: unknown) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return item;
    const type = (item as { type?: unknown }).type;
    const cls =
      typeof type === 'string' && Object.prototype.hasOwnProperty.call(LAYER_CLASSES, type)
        ? LAYER_CLASSES[type]
        : CanvasLayerBaseDto;
    return plainToInstance(cls, item);
  });
}

function isFormat(value: unknown): value is CanvasFormat {
  return typeof value === 'string' && (CANVAS_FORMAT_NAMES as string[]).includes(value);
}

function matchesFormat(dimension: 'width' | 'height') {
  return (value: unknown, args: ValidationArguments): boolean => {
    const format = (args.object as { format?: unknown }).format;
    return isFormat(format) && value === CANVAS_FORMATS[format][dimension];
  };
}

// Validadores de classe (não só da função parseCanvasDocument), para o ValidationPipe global e a função não divergirem.
function CanvasDimensionMatchesFormat(dimension: 'width' | 'height') {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'canvasDimensionMatchesFormat',
      target: target.constructor,
      propertyName,
      validator: { validate: matchesFormat(dimension) },
    });
  };
}

function CanvasWithinByteLimit() {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'canvasWithinByteLimit',
      target: target.constructor,
      propertyName,
      validator: {
        validate: (_value: unknown, args: ValidationArguments): boolean => {
          try {
            return Buffer.byteLength(JSON.stringify(args.object)) <= CANVAS_MAX_DOCUMENT_BYTES;
          } catch {
            return false;
          }
        },
      },
    });
  };
}

function CanvasUniqueLayerIds() {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'canvasUniqueLayerIds',
      target: target.constructor,
      propertyName,
      validator: {
        validate: (value: unknown): boolean => {
          if (!Array.isArray(value)) return true; // IsArray já recusa
          const ids = value.map((layer: { id?: unknown } | null) => layer?.id);
          return new Set(ids).size === ids.length;
        },
      },
    });
  };
}

export class CanvasDocumentDto {
  @IsIn([CANVAS_DOCUMENT_VERSION])
  version!: typeof CANVAS_DOCUMENT_VERSION;

  @IsIn(CANVAS_FORMAT_NAMES)
  format!: CanvasFormat;

  @IsInt()
  @CanvasDimensionMatchesFormat('width')
  width!: number;

  @IsInt()
  @CanvasDimensionMatchesFormat('height')
  height!: number;

  @IsArray()
  @ArrayMaxSize(CANVAS_MAX_LAYERS)
  @IsObject({ each: true })
  @CanvasUniqueLayerIds()
  @CanvasWithinByteLimit()
  @ValidateNested({ each: true })
  @Transform(({ value }: { value: unknown }) => toLayerInstances(value))
  layers!: CanvasLayerDto[];
}
