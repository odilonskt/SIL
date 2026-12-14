import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  ParseEnumPipe as NestParseEnumPipe,
  ParseEnumPipeOptions,
} from '@nestjs/common';
import { validationErrorResponse } from './validation-exception.factory';

/** Valor de rota fora da lista aceita (ex.: loja que não existe): pt-BR, sem a lista técnica do enum. */
export const INVALID_OPTION_MESSAGE = 'Opção inválida.';

/**
 * `ParseEnumPipe` do Nest com o 400 no formato do ValidationPipe global (mesmo motivo do `ParseUUIDPipe` daqui):
 * o do Nest responde "Validation failed (enum string is expected)", em inglês e sem `code`.
 */
@Injectable()
export class ParseEnumPipe<T = unknown> extends NestParseEnumPipe<T> {
  private readonly customFactory: boolean;

  constructor(enumType: T, options?: ParseEnumPipeOptions) {
    super(enumType, options);
    this.customFactory = Boolean(options?.exceptionFactory);
  }

  async transform(value: T, metadata: ArgumentMetadata): Promise<T> {
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      if (this.customFactory || !(error instanceof BadRequestException)) throw error;
      throw new BadRequestException(
        validationErrorResponse([
          { campo: metadata.data || 'valor', mensagem: INVALID_OPTION_MESSAGE },
        ]),
      );
    }
  }
}
