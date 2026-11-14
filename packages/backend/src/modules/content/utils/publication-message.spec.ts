import { composePublicationMessage } from './publication-message';

const LINK = 'https://sil.example/r/abc123?t=t1';
const SIGNATURE = 'Siga @minhaloja';
const NOTICE = '(link de afiliado)';

function body(description = 'Fone X sem fio'): string {
  return `🎧 ${description}\n\n👉 ${LINK}`;
}

describe('composePublicationMessage', () => {
  describe('aviso de afiliado (BR-PUB-010)', () => {
    it('post com link de afiliado leva o aviso, mesmo sem cupom', () => {
      const result = composePublicationMessage({ text: body(), affiliate: true, limit: 4096 });
      expect(result.text).toBe(`${body()}\n\n${NOTICE}`);
      expect(result.truncated).toBe(false);
    });

    it('post sem link de afiliado não leva aviso (seria uma afirmação falsa)', () => {
      const result = composePublicationMessage({
        text: 'Oi, pessoal',
        affiliate: false,
        limit: 4096,
      });
      expect(result.text).toBe('Oi, pessoal');
    });

    it('não duplica o aviso que o template já trouxe, em qualquer caixa e posição', () => {
      const atEnd = `${body()}\n\n(Link de Afiliado)`;
      expect(composePublicationMessage({ text: atEnd, affiliate: true, limit: 4096 }).text).toBe(
        atEnd,
      );
      const inMiddle = `(link de afiliado)\n${body()}`;
      expect(composePublicationMessage({ text: inMiddle, affiliate: true, limit: 4096 }).text).toBe(
        inMiddle,
      );
    });
  });

  describe('assinatura do canal (BR-PUB-011)', () => {
    it('vai depois do aviso, separada por linha em branco', () => {
      const result = composePublicationMessage({
        text: body(),
        signature: SIGNATURE,
        affiliate: true,
        limit: 4096,
      });
      expect(result.text).toBe(`${body()}\n\n${NOTICE}\n\n${SIGNATURE}`);
    });

    it('sem assinatura, nada é acrescentado', () => {
      const result = composePublicationMessage({
        text: body(),
        signature: '',
        affiliate: false,
        limit: 4096,
      });
      expect(result.text).toBe(body());
    });
  });

  describe('idempotência: reaplicar sobre o texto já composto não muda nada', () => {
    it.each([
      ['com aviso e assinatura', { signature: SIGNATURE, affiliate: true }],
      ['só com aviso', { signature: '', affiliate: true }],
      ['só com assinatura', { signature: SIGNATURE, affiliate: false }],
    ])('%s', (_name, opts) => {
      const first = composePublicationMessage({ text: body(), limit: 4096, ...opts });
      const second = composePublicationMessage({ text: first.text, limit: 4096, ...opts });
      expect(second.text).toBe(first.text);
    });

    it('texto longo: reaplicar no texto já encurtado devolve o mesmo texto', () => {
      const text = body('descrição muito longa '.repeat(40));
      const opts = { signature: SIGNATURE, affiliate: true, limit: 280 };
      const first = composePublicationMessage({ text, ...opts });
      const second = composePublicationMessage({ text: first.text, ...opts });
      expect(second.text).toBe(first.text);
      expect(second.truncated).toBe(false);
    });
  });

  describe('limite de caracteres: encurta o corpo, nunca o link, o aviso nem a assinatura', () => {
    const long = body('descrição muito longa do produto '.repeat(100));

    it.each([280, 1024, 2200])(
      'limite %i: cabe, com link, aviso e assinatura inteiros',
      (limit) => {
        const result = composePublicationMessage({
          text: long,
          signature: SIGNATURE,
          affiliate: true,
          limit,
        });
        expect(result.fits).toBe(true);
        expect(result.truncated).toBe(true);
        expect(result.text.length).toBeLessThanOrEqual(limit);
        expect(result.text).toContain(`👉 ${LINK}`);
        expect(result.text).toContain(NOTICE);
        expect(result.text.endsWith(`\n\n${NOTICE}\n\n${SIGNATURE}`)).toBe(true);
        expect(result.text).toContain('…');
      },
    );

    it('texto no limite exato não é tocado', () => {
      const text = body();
      const result = composePublicationMessage({ text, affiliate: false, limit: text.length });
      expect(result.text).toBe(text);
      expect(result.truncated).toBe(false);
    });

    it('texto com um caractere a mais que o limite é encurtado', () => {
      const text = body();
      const result = composePublicationMessage({ text, affiliate: false, limit: text.length - 1 });
      expect(result.truncated).toBe(true);
      expect(result.text.length).toBeLessThanOrEqual(text.length - 1);
      expect(result.text).toContain(LINK);
    });

    it('nome longo na mesma linha do link ("{nome} {link}"): encurta o nome, nunca desiste do post', () => {
      const text = `${'P'.repeat(400)} ${LINK}`;
      const result = composePublicationMessage({ text, affiliate: true, limit: 280 });
      expect(result.fits).toBe(true);
      expect(result.truncated).toBe(true);
      expect(result.text.length).toBeLessThanOrEqual(280);
      expect(result.text).toContain(` ${LINK}`);
      expect(result.text.endsWith(`\n\n${NOTICE}`)).toBe(true);
    });

    it('mantém a quebra de linha original e o marcador (👉) colado ao link', () => {
      const text = `${'palavra '.repeat(80)}\n\n👉 ${LINK}`;
      const result = composePublicationMessage({ text, affiliate: false, limit: 200 });
      expect(result.text).toMatch(/…\n\n👉 https:\/\/sil\.example\/r\/abc123\?t=t1$/);
    });

    it('o que vem depois do link (validade do cupom) fica enquanto couber', () => {
      const text = `${'texto '.repeat(200)}\n👉 ${LINK}\nVálido até 30/11`;
      const result = composePublicationMessage({ text, affiliate: true, limit: 300 });
      expect(result.text).toContain(`👉 ${LINK}\nVálido até 30/11`);
      expect(result.text.length).toBeLessThanOrEqual(300);
    });

    it('se o pós-link não cabe, descarta as últimas linhas dele antes de perder o link', () => {
      const text = `Oferta\n👉 ${LINK}\n${'x'.repeat(500)}`;
      const result = composePublicationMessage({ text, affiliate: true, limit: 120 });
      expect(result.fits).toBe(true);
      expect(result.text).toContain(LINK);
      expect(result.text).not.toContain('xxxxx');
      expect(result.text.length).toBeLessThanOrEqual(120);
    });

    it('não corta no meio de um emoji (par substituto)', () => {
      const text = `${'🎧'.repeat(300)}\n👉 ${LINK}`;
      const result = composePublicationMessage({ text, affiliate: false, limit: 101 });
      expect(result.text.length).toBeLessThanOrEqual(101);
      const head = result.text.split('\n')[0];
      expect(head).toMatch(/^(?:🎧)+…$/u);
    });

    it('texto sem link também é encurtado, com reticências', () => {
      const result = composePublicationMessage({
        text: 'palavra '.repeat(100),
        affiliate: false,
        limit: 50,
      });
      expect(result.text.length).toBeLessThanOrEqual(50);
      expect(result.text.endsWith('…')).toBe(true);
    });

    it('quando link, aviso e assinatura não cabem no limite: fits=false e nada é cortado', () => {
      const text = body();
      const result = composePublicationMessage({
        text,
        signature: SIGNATURE,
        affiliate: true,
        limit: 30,
      });
      expect(result.fits).toBe(false);
      expect(result.truncated).toBe(false);
      expect(result.text).toContain(LINK);
      expect(result.text).toContain(NOTICE);
    });
  });
});
