import { AFFILIATE_DISCLOSURE } from './template-facts';

/**
 * Post com cupom leva o aviso "(link de afiliado)" (BR-COUP-007). Só acrescenta se o texto ainda não o menciona
 * (o template pode trazer o próprio), e nunca em post sem cupom. Compartilhado por campanhas e pelo compositor.
 */
export function withAffiliateDisclosure(text: string, hasCoupon: boolean): string {
  if (!hasCoupon || text.toLowerCase().includes(AFFILIATE_DISCLOSURE)) {
    return text;
  }
  return `${text}\n\n(${AFFILIATE_DISCLOSURE})`;
}
