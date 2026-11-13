import { SocialPlatform } from '../../../../generated/prisma/client';
import {
  AUTO_COPY_VARIANTS,
  AutoCopyInput,
  AutoCopyLayout,
  chooseLayout,
  composeDeterministicCopy,
  shortenName,
} from './deterministic-copy';
import { placeholdersUsedIn, TEMPLATE_VARIABLES } from './render-template';

const LINK = 'https://sil.example/r/abc123';
const COUPON = {
  code: 'BEMVINDO10',
  kind: 'PERCENT' as const,
  value: 10,
  expiresAt: new Date('2026-12-31T12:00:00Z'),
};

function input(overrides: Partial<AutoCopyInput> = {}): AutoCopyInput {
  return {
    product: { name: 'Fone Bluetooth XYZ', price: 99.9, originalPrice: 149.9 },
    coupon: null,
    link: LINK,
    marketplace: 'AMAZON',
    platform: SocialPlatform.TELEGRAM,
    ...overrides,
  };
}

const LAYOUTS = Object.keys(AUTO_COPY_VARIANTS) as AutoCopyLayout[];
const ALL_VARIANTS = LAYOUTS.flatMap((layout) => AUTO_COPY_VARIANTS[layout]);

describe('composeDeterministicCopy', () => {
  describe('escolha do layout', () => {
    it.each([
      ['cupom vence tudo', { coupon: COUPON }, 'cupom'],
      ['preço original maior que o atual: oferta', {}, 'oferta'],
      [
        'preço original igual ao atual: só preço',
        { product: { name: 'P', price: 50, originalPrice: 50 } },
        'preco',
      ],
      [
        'preço original menor que o atual: só preço',
        { product: { name: 'P', price: 80, originalPrice: 50 } },
        'preco',
      ],
      [
        'sem preço original: só preço',
        { product: { name: 'P', price: 50, originalPrice: null } },
        'preco',
      ],
      [
        'sem preço nenhum: simples',
        { product: { name: 'P', price: null, originalPrice: null } },
        'simples',
      ],
      [
        'só preço original (sem o atual): simples',
        { product: { name: 'P', price: null, originalPrice: 50 } },
        'simples',
      ],
      [
        'preço zero é "sem preço"',
        { product: { name: 'P', price: 0, originalPrice: 50 } },
        'simples',
      ],
      [
        'preço negativo é "sem preço"',
        { product: { name: 'P', price: -5, originalPrice: null } },
        'simples',
      ],
      [
        'preço NaN é "sem preço"',
        { product: { name: 'P', price: Number.NaN, originalPrice: null } },
        'simples',
      ],
    ] as [string, Partial<AutoCopyInput>, AutoCopyLayout][])('%s', (_name, overrides, layout) => {
      expect(composeDeterministicCopy(input(overrides)).layout).toBe(layout);
    });

    it('chooseLayout é a mesma regra, exposta', () => {
      expect(chooseLayout({ price: 10, originalPrice: 20 }, null)).toBe('oferta');
    });
  });

  describe('só usa os fatos recebidos', () => {
    it('oferta: nome, os dois preços formatados em reais e o link, nada de percentual', () => {
      const { text } = composeDeterministicCopy(input());

      expect(text).toContain('Fone Bluetooth XYZ');
      expect(text).toMatch(/R\$\s?149,90/);
      expect(text).toMatch(/R\$\s?99,90/);
      expect(text).toContain(LINK);
      expect(text).not.toContain('%');
    });

    it('cupom: código, validade em pt-BR, marketplace, link e o aviso de afiliado', () => {
      const { text } = composeDeterministicCopy(input({ coupon: COUPON }));

      expect(text).toContain('BEMVINDO10');
      expect(text).toContain('31/12/2026');
      expect(text).toContain('AMAZON');
      expect(text).toContain(LINK);
      expect(text).toContain('(link de afiliado)');
    });

    it.each([
      ['preco', { product: { name: 'Caneta', price: 5, originalPrice: null } }],
      ['simples', { product: { name: 'Caneta', price: null, originalPrice: null } }],
    ] as [string, Partial<AutoCopyInput>][])('%s: não menciona preço que não existe', (_n, o) => {
      const { text } = composeDeterministicCopy(input(o));

      expect(text).toContain('Caneta');
      expect(text).toContain(LINK);
      if (o.product?.price === null) expect(text).not.toMatch(/R\$/);
    });

    it('nenhum texto do conjunto afirma depoimento, urgência, escassez ou percentual', () => {
      const forbidden =
        /recomend|usei|andei|testei|aprovad|corre\b|corra|últim|estoque|limitad|garant|melhor preço|imperd|%|grátis|gratuit/i;

      for (const body of ALL_VARIANTS) {
        expect({ body, match: body.match(forbidden)?.[0] }).toEqual({ body, match: undefined });
      }
    });

    it('só usa variáveis do conjunto fechado e nunca {desconto}', () => {
      for (const body of ALL_VARIANTS) {
        const used = placeholdersUsedIn(body);
        expect(used.every((v) => (TEMPLATE_VARIABLES as readonly string[]).includes(v))).toBe(true);
        expect(used).not.toContain('desconto');
        expect(used).toContain('link');
      }
    });

    it('{nome} aparece exatamente uma vez fora do layout de cupom (o encurtamento depende disso)', () => {
      for (const layout of LAYOUTS) {
        for (const body of AUTO_COPY_VARIANTS[layout]) {
          const occurrences = body.split('{nome}').length - 1;
          expect(occurrences).toBe(layout === 'cupom' ? 0 : 1);
        }
      }
    });

    it('normaliza espaços e quebras de linha do nome', () => {
      const { text } = composeDeterministicCopy(
        input({
          product: { name: '  Fone \n\t  Bluetooth   XYZ ', price: 99.9, originalPrice: null },
        }),
      );

      expect(text).toContain('Fone Bluetooth XYZ');
      expect(text).not.toMatch(/\t/);
    });
  });

  describe('determinismo', () => {
    it('mesma entrada, mesmo texto, sempre', () => {
      const first = composeDeterministicCopy(input({ seed: 'link-1' }));
      for (let i = 0; i < 5; i++) {
        expect(composeDeterministicCopy(input({ seed: 'link-1' }))).toEqual(first);
      }
    });

    it('a variação entre seeds existe: todas as variantes de um layout aparecem', () => {
      const texts = new Set(
        Array.from(
          { length: 60 },
          (_, i) =>
            composeDeterministicCopy(
              input({
                seed: `link-${i}`,
                product: { name: 'Caneta', price: 5, originalPrice: null },
              }),
            ).text,
        ),
      );

      expect(texts.size).toBe(AUTO_COPY_VARIANTS.preco.length);
    });

    it('sem seed, usa o nome do produto (estável)', () => {
      expect(composeDeterministicCopy(input()).text).toBe(composeDeterministicCopy(input()).text);
    });

    it('o canal entra na escolha: o mesmo produto pode variar entre canais, mas é estável por canal', () => {
      const byPlatform = (platform: SocialPlatform) =>
        composeDeterministicCopy(
          input({
            platform,
            seed: 's',
            product: { name: 'Caneta', price: 5, originalPrice: null },
          }),
        ).text;
      const platforms = Object.values(SocialPlatform);

      expect(new Set(platforms.map(byPlatform)).size).toBeGreaterThan(1);
      platforms.forEach((p) => expect(byPlatform(p)).toBe(byPlatform(p)));
    });
  });

  describe('limite do canal e assinatura', () => {
    // ~420 caracteres: estoura os 280 do X em qualquer variante (o maior texto fixo tem menos de 100).
    const BASE_NAME =
      'Fone de Ouvido Bluetooth Sem Fio com Cancelamento de Ruído Ativo e Microfone Embutido Bateria de 40 Horas Resistente a Água Modelo XYZ Edição Especial Preto Fosco com Estojo de Carregamento Rápido USB-C';
    const LONG_NAME = `${BASE_NAME} ${BASE_NAME}`;

    it('cabe no limite sem mexer em nada quando o texto já é curto', () => {
      const r = composeDeterministicCopy(input());

      expect(r.truncated).toBe(false);
      expect(r.warnings).toEqual([]);
      expect(r.charCount).toBe(r.text.length);
      expect(r.limit).toBe(4096);
    });

    it('X (280): encurta só o nome, mantém o link inteiro e o texto cabe', () => {
      const r = composeDeterministicCopy(
        input({
          platform: SocialPlatform.X,
          product: { name: LONG_NAME, price: 99.9, originalPrice: 149.9 },
        }),
      );

      expect(r.limit).toBe(280);
      expect(r.text.length).toBeLessThanOrEqual(280);
      expect(r.truncated).toBe(true);
      expect(r.text).toContain('…');
      expect(r.text.endsWith(LINK)).toBe(true);
      expect(r.text).toMatch(/R\$\s?149,90/);
      expect(r.text).toMatch(/R\$\s?99,90/);
      expect(r.warnings).toEqual([expect.stringContaining('Nome do produto encurtado')]);
    });

    it('a assinatura vai ao fim, conta no limite e nunca é cortada', () => {
      const signature = 'Siga @canal para mais achados';
      const r = composeDeterministicCopy(
        input({
          platform: SocialPlatform.X,
          signature,
          product: { name: LONG_NAME, price: 99.9, originalPrice: 149.9 },
        }),
      );

      expect(r.text.endsWith(`\n\n${signature}`)).toBe(true);
      expect(r.text.length).toBeLessThanOrEqual(280);
      expect(r.text).toContain(LINK);
    });

    it('assinatura vazia ou só de espaços não deixa linhas sobrando', () => {
      const r = composeDeterministicCopy(input({ signature: '  \n ' }));

      expect(r.text.endsWith(LINK)).toBe(true);
    });

    it('se nem um nome mínimo cabe, não encurta: devolve o texto inteiro e avisa que passou do limite', () => {
      const signature = 'x'.repeat(300);
      const r = composeDeterministicCopy(input({ platform: SocialPlatform.X, signature }));

      expect(r.truncated).toBe(false);
      expect(r.text).toContain(signature);
      expect(r.text).toContain(LINK);
      expect(r.text).toContain('Fone Bluetooth XYZ');
      expect(r.text.length).toBeGreaterThan(280);
      expect(r.warnings).toEqual([expect.stringContaining('excede o limite de 280')]);
    });

    it('cupom: não tenta encurtar nome (o layout nem usa o nome) e só avisa se passar do limite', () => {
      const r = composeDeterministicCopy(
        input({
          platform: SocialPlatform.X,
          coupon: COUPON,
          signature: 'y'.repeat(300),
          product: { name: LONG_NAME, price: 10, originalPrice: null },
        }),
      );

      expect(r.truncated).toBe(false);
      expect(r.warnings).toEqual([expect.stringContaining('excede o limite de 280')]);
    });
  });
});

describe('shortenName', () => {
  it('não mexe em nome que já cabe', () => {
    expect(shortenName('Fone XYZ', 20)).toBe('Fone XYZ');
    expect(shortenName('1234567890', 10)).toBe('1234567890');
  });

  it('corta em fronteira de palavra, tira pontuação do fim e termina em reticências', () => {
    const out = shortenName('Fone de Ouvido Bluetooth, Sem Fio e Muito Mais', 26);

    expect(out.length).toBeLessThanOrEqual(26);
    expect(out.endsWith('…')).toBe(true);
    expect(out).toBe('Fone de Ouvido Bluetooth…');
  });

  it('não corta no meio de uma palavra quando há espaço para cortar antes dela', () => {
    // O corte cru em 27 caracteres cairia em "Galaxy S": o certo é parar depois de "Galaxy".
    const out = shortenName('Smartphone Samsung Galaxy S23 Ultra 256GB', 28);

    expect(out).toBe('Smartphone Samsung Galaxy…');
    expect(out.length).toBeLessThanOrEqual(28);
  });

  it('sem espaço útil para cortar, corta no limite', () => {
    const out = shortenName('A'.repeat(40), 15);

    expect(out).toBe(`${'A'.repeat(14)}…`);
    expect(out.length).toBe(15);
  });

  it('nunca deixa metade de um emoji no fim', () => {
    // 13 letras + emoji (2 unidades): o corte em 14 caem no meio do par substituto.
    const out = shortenName(`${'B'.repeat(13)}😀 resto do nome do produto`, 15);

    expect(out.endsWith('…')).toBe(true);
    const beforeEllipsis = out.slice(0, -1);
    const last = beforeEllipsis.charCodeAt(beforeEllipsis.length - 1);
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    expect(out.length).toBeLessThanOrEqual(15);
  });
});
