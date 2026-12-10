import { textFromHtml } from './text-from-html';

describe('textFromHtml hostile input (QA)', () => {
  it.each([
    ['nested tag split', '<scr<script>ipt>alert(1)</scr</script>ipt>'],
    ['double-encoded', '&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt;'],
  ])('%s does not yield an executable tag', (_n, html) => {
    expect(textFromHtml(html)).not.toMatch(/<script/i);
  });

  it.each([
    ['200k "<"', '<'.repeat(200_000)],
    ['200k "<a"', '<a'.repeat(100_000)],
    ['200k "&amp;"', '&amp;'.repeat(40_000)],
    ['unclosed comment', '<!--'.repeat(50_000)],
  ])('%s runs in linear time', (_n, html) => {
    const t = Date.now();
    textFromHtml(html);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
