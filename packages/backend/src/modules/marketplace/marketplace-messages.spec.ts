import { BadRequestException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import {
  MARKETPLACE_LABEL,
  missingAffiliateTagMessage,
  missingStoreKeysMessage,
} from './marketplace-messages';
import { parseStoreCredential } from './providers/store-credential';

describe('mensagens de credencial que falta (#926)', () => {
  const ALL = Object.values(Marketplace) as Marketplace[];

  it('toda loja do enum tem nome de exibição', () => {
    for (const m of ALL) {
      expect(MARKETPLACE_LABEL[m]).toEqual(expect.any(String));
      expect(MARKETPLACE_LABEL[m].length).toBeGreaterThan(0);
    }
  });

  it.each(ALL)('%s: sem rota de API nem valor de enum no texto', (m) => {
    const msg = missingAffiliateTagMessage(m);
    expect(msg).not.toMatch(/PUT|\/marketplace-tags|\(|\)/);
    // "HP" é o nome de exibição e também o valor do enum: aí não dá para distinguir.
    if (MARKETPLACE_LABEL[m] !== m) expect(msg).not.toContain(m);
    expect(msg).toContain(MARKETPLACE_LABEL[m]);
    expect(msg).toContain('Credenciais');
  });

  it('Shopee: gerar link e prévia mostram a mesma mensagem', () => {
    const aoGerarLink = missingAffiliateTagMessage(Marketplace.SHOPEE);
    let naPrevia = '';
    try {
      parseStoreCredential('Shopee', undefined, ['appId', 'secret']);
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      naPrevia = (err as BadRequestException).message;
    }
    expect(aoGerarLink).toBe('Para usar a loja Shopee, cadastre suas chaves em Credenciais.');
    expect(naPrevia).toBe(aoGerarLink);
  });

  it('loja de ID simples pede o ID de afiliado', () => {
    expect(missingAffiliateTagMessage(Marketplace.MERCADO_LIVRE)).toBe(
      'Para gerar links da loja Mercado Livre, cadastre seu ID de afiliado em Credenciais.',
    );
  });

  it('chaves que faltam: texto fixo, sem o valor recebido', () => {
    expect(missingStoreKeysMessage('eBay')).toBe(
      'Para usar a loja eBay, cadastre suas chaves em Credenciais.',
    );
  });
});
