/**
 * Texto do 429 do rate limit (#967). Chega ao usuário final, então fica em português e sem o
 * nome da classe da exceção (antes saía "ThrottlerException: Too Many Requests"). Não promete
 * um tempo fixo porque as rotas têm janelas diferentes: o ThrottlerGuard já manda o cabeçalho
 * Retry-After com os segundos que faltam.
 */
export const THROTTLER_ERROR_MESSAGE =
  'Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo.';
