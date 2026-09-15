// Mock manual só pro ambiente de teste — @nestjs/mapped-types é publicado
// como ESM puro (usa import.meta.url), que o Jest não consegue transformar
// pra CommonJS de jeito nenhum (não existe equivalente CJS pra import.meta).
// Isso nunca é usado em runtime real (só quando o Jest resolve o pacote),
// então não afeta o comportamento de PartialType/PickType/etc. na aplicação.
// Não precisa reproduzir a semântica real (copiar decorators de validação
// tornando campos opcionais) — os specs testam lógica de serviço/controller
// com Prisma mockado, não validação de DTO, então só precisa devolver algo
// com o mesmo formato de classe sem quebrar o parser.
export function PartialType<T>(classRef: T): T {
  return classRef;
}

export function PickType<T>(classRef: T, _keys: (keyof T)[]): T {
  return classRef;
}

export function OmitType<T>(classRef: T, _keys: (keyof T)[]): T {
  return classRef;
}

export function IntersectionType<T>(a: T, _b: unknown): T {
  return a;
}
