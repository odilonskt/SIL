import { z } from 'zod';
import type { GeminiFunctionDeclaration } from '../../shared/ai/gemini.client';
import type { ChatTool } from './chat-tool';

/** Nomes de propriedade que nunca podem estar no schema de uma ferramenta (BR-CHAT-003). */
const FORBIDDEN_PROPERTY =
  /^(user_?id|owner_?id|e-?mail|password|secret|token|api_?key|authorization)$/i;

// O Gemini aceita só um subconjunto do OpenAPI e devolve 400 para o resto (`$schema`, `additionalProperties`,
// `pattern` longo, `$ref`, `const`...). Lista de permitidos em vez de lista de proibidos: palavra nova do Zod não vaza.
const PASS_THROUGH = new Set([
  'type',
  'description',
  'title',
  'enum',
  'required',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
]);
const ALLOWED_FORMATS = new Set(['date-time', 'enum']);

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function prune(node: Json): Json {
  const out: Json = {};
  for (const [key, value] of Object.entries(node)) {
    if (PASS_THROUGH.has(key)) out[key] = value;
    else if (key === 'format' && typeof value === 'string' && ALLOWED_FORMATS.has(value)) {
      out[key] = value;
    } else if (key === 'const') out.enum = [value];
    else if (key === 'properties' && isObject(value)) {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [
          name,
          isObject(child) ? prune(child) : child,
        ]),
      );
    } else if (key === 'items' && isObject(value)) out.items = prune(value);
    else if (key === 'anyOf' && Array.isArray(value)) {
      out.anyOf = value.map((child) => (isObject(child) ? prune(child) : child));
    }
  }
  return out;
}

/** JSON Schema completo do Zod (com `additionalProperties`), usado só para validar a ferramenta no registro. */
export function rawParamsJsonSchema(schema: z.ZodObject): Json {
  return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'throw' }) as Json;
}

/** Propriedades proibidas em qualquer nível do schema (vazio = ok). */
export function findForbiddenProperties(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((child) => findForbiddenProperties(child, found));
  else if (isObject(node)) {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'properties' && isObject(value)) {
        for (const name of Object.keys(value)) if (FORBIDDEN_PROPERTY.test(name)) found.push(name);
      }
      findForbiddenProperties(value, found);
    }
  }
  return found;
}

/** `parameters` da declaração: `z.toJSONSchema` sem `$schema`, `additionalProperties` e o resto do que o Gemini rejeita. */
export function toFunctionParameters(schema: z.ZodObject): Json | undefined {
  const pruned = prune(rawParamsJsonSchema(schema));
  const properties = pruned.properties;
  // Objeto sem propriedades: o Gemini recusa `properties` vazio, então a ferramenta fica sem `parameters`.
  if (!isObject(properties) || Object.keys(properties).length === 0) return undefined;
  return pruned;
}

export function toFunctionDeclaration(tool: ChatTool): GeminiFunctionDeclaration {
  const parameters = toFunctionParameters(tool.params);
  return {
    name: tool.name,
    description: tool.description,
    ...(parameters ? { parameters } : {}),
  };
}
