import { CONTENT_TEMPLATE_PRESETS } from '../content-template-presets';
import { renderTemplate } from './render-template';
import { templateUsesCoupon } from './render-template';
import { buildTemplateFacts } from './template-facts';

const product = { name: 'P', description: 'd', price: 80, originalPrice: 100 };
const coupon = {
  code: 'OFF10',
  kind: 'PERCENT' as const,
  value: 10,
  expiresAt: new Date('2026-07-01T00:00:00Z'),
};
const extra = { link: 'L', marketplace: 'AMAZON' };

describe('buildTemplateFacts', () => {
  it('mantem as variaveis existentes', () => {
    const f = buildTemplateFacts(product, extra);
    expect(f).toMatchObject({ productName: 'P', link: 'L', discountPercent: '20%' });
    expect(f.price).toContain('80');
  });

  it('cupom valido preenche codigo, desconto e validade', () => {
    expect(buildTemplateFacts(product, { ...extra, coupon })).toMatchObject({
      couponCode: 'OFF10',
      couponDiscount: '10%',
      couponExpires: '01/07/2026',
    });
  });

  it('sem cupom as variaveis ficam vazias', () => {
    expect(buildTemplateFacts(product, { ...extra, coupon: null })).toMatchObject({
      couponCode: '',
      couponDiscount: '',
      couponExpires: '',
    });
  });

  it('preset cupom renderiza e traz o aviso de link de afiliado', () => {
    const preset = CONTENT_TEMPLATE_PRESETS.find((p) => p.id === 'cupom');
    const out = renderTemplate(preset!.body, buildTemplateFacts(product, { ...extra, coupon }));
    expect(out).toContain('OFF10');
    expect(out).toContain('link de afiliado');
  });
});

describe('templateUsesCoupon', () => {
  it.each([
    ['{{couponCode}}', true],
    ['a {{ couponDiscount }}', true],
    ['{{couponExpires }}', true],
    ['{{productName}} {{price}}', false],
    ['couponCode', false],
  ])('%s -> %s', (body, expected) => {
    expect(templateUsesCoupon(body)).toBe(expected);
  });
});
