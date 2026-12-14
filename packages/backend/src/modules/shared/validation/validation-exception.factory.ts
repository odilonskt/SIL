import { BadRequestException, ValidationError } from '@nestjs/common';

/** Rótulos para o usuário final: o nome técnico do campo (productId, UUID...) não sai da API. */
const FIELD_LABELS: Record<string, string> = {
  name: 'Nome',
  email: 'E-mail',
  password: 'Senha',
  subject: 'Assunto',
  body: 'Texto',
  title: 'Título',
  description: 'Descrição',
  productUrl: 'Link do produto',
  productId: 'Produto',
  templateId: 'Modelo',
  marketplace: 'Marketplace',
  rating: 'Nota',
  url: 'Link',
  price: 'Preço',
  page: 'Página',
  limit: 'Limite',
};

type MessageBuilder = (label: string, original: string) => string;

const num = (text: string) => /(\d+(?:\.\d+)?)/.exec(text)?.[1] ?? '';

/** Mensagem em pt-BR por constraint do class-validator. */
const CONSTRAINT_MESSAGES: Record<string, MessageBuilder> = {
  isNotEmpty: (l) => `${l} é obrigatório.`,
  isDefined: (l) => `${l} é obrigatório.`,
  isString: (l) => `${l} deve ser um texto.`,
  isNumber: (l) => `${l} deve ser um número.`,
  isInt: (l) => `${l} deve ser um número inteiro.`,
  isBoolean: (l) => `${l} deve ser verdadeiro ou falso.`,
  isArray: (l) => `${l} deve ser uma lista.`,
  isEmail: (l) => `${l} inválido.`,
  isUrl: (l) => `${l} inválido.`,
  isUUID: (l) => `${l} inválido.`,
  isEnum: (l) => `${l} tem um valor não aceito.`,
  ExactlyOneChannelTarget: () =>
    'Informe connectionId (UUID) ou platform (valor válido) — um dos dois, nunca os dois nem nenhum.',
  isIn: (l) => `${l} tem um valor não aceito.`,
  maxLength: (l, o) => `${l} deve ter no máximo ${num(o)} caracteres.`,
  minLength: (l, o) => `${l} deve ter no mínimo ${num(o)} caracteres.`,
  max: (l, o) => `${l} deve ser no máximo ${num(o)}.`,
  min: (l, o) => `${l} deve ser no mínimo ${num(o)}.`,
  arrayMaxSize: (l, o) => `${l} aceita no máximo ${num(o)} itens.`,
  arrayMinSize: (l, o) => `${l} precisa de no mínimo ${num(o)} itens.`,
};

const TYPE_CONSTRAINTS = new Set(['isString', 'isNumber', 'isInt', 'isBoolean', 'isArray']);

const WHITELIST_MESSAGE = 'A requisição tem um campo que não é aceito.';

export interface FieldError {
  campo: string;
  mensagem: string;
}

function flatten(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const label = FIELD_LABELS[error.property] ?? 'Campo';
    // Tipo errado já explica o erro: não soma mensagem de tamanho/faixa do mesmo campo.
    const all = Object.entries(error.constraints ?? {});
    const typed = all.filter(([c]) => TYPE_CONSTRAINTS.has(c));
    const own = (typed.length ? typed : all).map(([constraint, original]) => ({
      campo: path,
      mensagem:
        constraint === 'whitelistValidation'
          ? WHITELIST_MESSAGE
          : (CONSTRAINT_MESSAGES[constraint]?.(label, original) ?? `${label} está inválido.`),
    }));
    return [...own, ...flatten(error.children ?? [], path)];
  });
}

/**
 * `exceptionFactory` do ValidationPipe global (#923, #791): 400 com `message` em
 * pt-BR (mesmo formato string[] que o front já lê) e `errors` com { campo, mensagem }.
 */
export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  return new BadRequestException(validationErrorResponse(flatten(errors)));
}

/** Corpo do 400 de validação; também usado pelo ParseUUIDPipe compartilhado (#956). */
export function validationErrorResponse(list: FieldError[]) {
  const messages = [...new Set(list.map((e) => e.mensagem))];
  return {
    statusCode: 400,
    code: 'VALIDATION_ERROR' as const,
    message: messages.length ? messages : ['Dados inválidos.'],
    errors: list,
  };
}
