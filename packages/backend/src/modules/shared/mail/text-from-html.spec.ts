import { MAX_HTML_CHARS, textFromHtml } from './text-from-html';

/** Mede o tempo e devolve o resultado; o teto é folgado (CI lento) mas derruba qualquer custo quadrático. */
function timed(input: string): { out: string; ms: number } {
  const start = process.hrtime.bigint();
  const out = textFromHtml(input);
  return { out, ms: Number(process.hrtime.bigint() - start) / 1e6 };
}

describe('textFromHtml (#810)', () => {
  it('mantém parágrafos, listas e links legíveis', () => {
    const out = textFromHtml(
      '<style>p{color:red}</style><p>Olá, <b>Ana</b></p><ul><li>um</li><li>dois</li></ul>' +
        '<a href="https://sil.app/x?a=1&amp;b=2">Abrir</a><br>fim',
    );

    expect(out).toBe('Olá, Ana\n\n- um\n- dois\nAbrir (https://sil.app/x?a=1&b=2)\nfim');
    expect(out).not.toContain('color:red');
  });

  it('decodifica entidades UMA vez: &amp;lt; vira &lt;, nunca <', () => {
    expect(textFromHtml('<p>&amp;lt;script&amp;gt; &amp;amp;</p>')).toBe('&lt;script&gt; &amp;');
    expect(textFromHtml('a &lt;b&gt; &quot;c&quot; &#39;d&#39; &#x41;&nbsp;e')).toBe(
      'a <b> "c" \'d\' A e',
    );
  });

  it('entidade inválida ou desconhecida fica como está', () => {
    expect(textFromHtml('&#0; &#xD800; &#99999999; &naoexiste;')).toBe(
      '&#0; &#xD800; &#99999999; &naoexiste;',
    );
  });

  it('<scr<script>ipt>: nenhuma tag sobrevive e nada vira marcação nova', () => {
    const out = textFromHtml('<scr<script>ipt>alert(1)</scr</script>ipt>');

    expect(out).not.toMatch(/<\/?script/i);
  });

  it('tags aninhadas e sem fechar não vazam o resto', () => {
    expect(textFromHtml('<div><p>oi <b>x')).toBe('oi x');
    expect(textFromHtml('antes <img src="x" onerror="alert(1)')).toBe('antes');
    expect(textFromHtml('antes <style>body{}')).toBe('antes');
    expect(textFromHtml('antes <script>alert(1)')).toBe('antes');
  });

  it('"<" solto é texto', () => {
    expect(textFromHtml('1 < 2 e 3 << 4')).toBe('1 < 2 e 3 << 4');
  });

  it('link com href perigoso (javascript:) não vira URL no texto', () => {
    expect(textFromHtml('<a href="javascript:alert(1)">clique</a>')).toBe('clique');
  });

  it.each([undefined, null, 42, {}, ''])('entrada %p devolve string vazia sem lançar', (input) => {
    expect(textFromHtml(input as never)).toBe('');
  });

  it('entrada gigante é cortada no teto', () => {
    const out = textFromHtml('a'.repeat(MAX_HTML_CHARS * 3));

    expect(out.length).toBe(MAX_HTML_CHARS);
  });

  describe('entradas hostis: tempo linear', () => {
    it.each([
      ['1 milhão de "<"', '<'.repeat(1_000_000)],
      ['<a< repetido sem ">"', '<a'.repeat(300_000)],
      ['<style sem fechar', '<style>' + 'x'.repeat(400_000)],
      ['<style repetido sem </style>', '<style>'.repeat(60_000)],
      ['espaços sem quebra de linha', ' '.repeat(400_000) + 'x'],
      ['tags vazias em sequência', '<p></p>'.repeat(70_000)],
      ['&amp; repetido', '&amp;'.repeat(90_000)],
    ])('%s', (_name, input) => {
      const { ms } = timed(input);

      expect(ms).toBeLessThan(1500);
    });

    it('dobrar a entrada não quadruplica o tempo', () => {
      const small = '<p>&amp;x </p>'.repeat(15_000);
      textFromHtml(small); // aquece o JIT
      const t1 = Math.max(timed(small).ms, 1);
      const t2 = timed(small + small).ms;

      expect(t2).toBeLessThan(t1 * 6 + 50);
    });
  });
});
