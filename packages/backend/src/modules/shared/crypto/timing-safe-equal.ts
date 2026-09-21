import { timingSafeEqual } from 'node:crypto';

/**
 * Compara duas strings em tempo constante, pra checagem de segredos
 * compartilhados (ex.: secret token de webhook) sem vazar timing pela
 * diferença de conteúdo — mesmo padrão já usado na verificação de
 * assinatura do Mercado Pago (ver verify-mercadopago-signature.ts).
 * Tamanhos diferentes retornam false direto: `timingSafeEqual` exige
 * buffers do mesmo tamanho, e o comprimento de um secret fixo não é,
 * sozinho, informação sensível.
 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'utf8');
  const bufferB = Buffer.from(b, 'utf8');

  if (bufferA.length !== bufferB.length) {
    return false;
  }

  return timingSafeEqual(bufferA, bufferB);
}
