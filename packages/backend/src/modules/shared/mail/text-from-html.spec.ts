import { textFromHtml } from './text-from-html';

describe('textFromHtml', () => {
  describe('caso normal', () => {
    it('remove tags e mantém as quebras de <br>, </p> e <li>', () => {
      const html = '<p>Olá, <b>Ana</b></p><p>Linha<br/>dois</p><ul><li>um</li><li>dois</li></ul>';
      expect(textFromHtml(html)).toBe('Olá, Ana\nLinha\ndois\num\ndois');
    });

    it('remove <style> e <script> com o conteúdo, em qualquer caixa', () => {
      const html = '<STYLE>p{color:red}</STYLE><p>oi</p><script>alert(1)</script>fim';
      expect(textFromHtml(html)).toBe('oi\nfim');
    });

    it('decodifica as entidades dos templates', () => {
      expect(textFromHtml('<p>A&nbsp;&amp;&nbsp;B &lt;x&gt; &quot;y&quot; &#39;z&#39;</p>')).toBe(
        'A & B <x> "y" \'z\'',
      );
    });

    it('colapsa espaços no fim da linha e linhas em branco em excesso', () => {
      expect(textFromHtml('<p>a   </p><p></p><p></p><p></p><p>b</p>')).toBe('a\n\nb');
    });

    it('mantém "<" e "&" soltos como texto', () => {
      expect(textFromHtml('3 < 5 & 7 > 2')).toBe('3 < 5 & 7 > 2');
    });
  });

  describe('caso hostil', () => {
    it('"<scr<script>ipt>" não deixa "<script" na saída', () => {
      const text = textFromHtml('<scr<script>ipt>alert(1)');
      expect(text.toLowerCase()).not.toContain('<script');
      expect(text).toBe('ipt>alert(1)');
    });

    it('"&amp;lt;" decodifica uma vez só (sem escape duplo)', () => {
      expect(textFromHtml('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
    });

    it('entidade que vira "<" não é reinterpretada como tag', () => {
      expect(textFromHtml('&lt;b&gt;negrito&lt;/b&gt;')).toBe('<b>negrito</b>');
    });

    it('comentário e tag sem fechamento não vazam conteúdo nem quebram', () => {
      expect(textFromHtml('a<!-- segredo -->b')).toBe('ab');
      expect(textFromHtml('a<style>sem fim')).toBe('asem fim');
      expect(textFromHtml('a<b')).toBe('a<b');
    });

    it.each([
      ['100 mil "<"', '<'.repeat(100_000)],
      ['100 mil "<style"', '<style'.repeat(100_000)],
      ['50 mil "<style>"', '<style>'.repeat(50_000)],
      ['50 mil "<!--x>"', '<!--x>'.repeat(50_000)],
      ['100 mil "&"', '&'.repeat(100_000)],
      ['100 mil espaços e "<"', `${' '.repeat(100_000)}<`],
      ['"<" seguidos de um ">" final', `${'<a'.repeat(100_000)}>`],
    ])('termina em tempo curto com %s', (_nome, html) => {
      const start = Date.now();
      textFromHtml(html);
      expect(Date.now() - start).toBeLessThan(1000);
    });

    it('descarta o excesso acima do limite de entrada', () => {
      const text = textFromHtml(`${'a'.repeat(300_000)}`);
      expect(text.length).toBeLessThanOrEqual(200_000);
    });
  });
});
