import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  ParseUUIDPipe as NestParseUUIDPipe,
  ParseUUIDPipeOptions,
} from '@nestjs/common';
import { validationErrorResponse } from './validation-exception.factory';

/** Mensagem do id de rota que não é UUID (#956): pt-BR, sem "uuid" nem nome da exceção. */
export const INVALID_ID_MESSAGE = 'Identificador inválido.';

/**
 * `ParseUUIDPipe` do Nest com o 400 no mesmo formato do ValidationPipe global (#956, #791):
 * `{ statusCode, code: 'VALIDATION_ERROR', message: string[], errors: [{ campo, mensagem }] }`.
 * O do Nest responde "Validation failed (uuid is expected)", em inglês e sem `code`.
 * Use este em vez do de `@nestjs/common` (um teste confere os controllers).
 */
@Injectable()
export class ParseUUIDPipe extends NestParseUUIDPipe {
  private readonly customFactory: boolean;

  constructor(options?: ParseUUIDPipeOptions) {
    super(options);
    this.customFactory = Boolean(options?.exceptionFactory);
  }

  async transform(value: string, metadata: ArgumentMetadata): Promise<string> {
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      if (this.customFactory || !(error instanceof BadRequestException)) throw error;
      throw new BadRequestException(
        validationErrorResponse([{ campo: metadata.data || 'id', mensagem: INVALID_ID_MESSAGE }]),
      );
    }
  }
}
