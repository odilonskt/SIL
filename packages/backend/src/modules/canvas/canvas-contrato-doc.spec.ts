import { readFileSync } from 'fs';
import { join } from 'path';
import { parseCanvasDocument } from './canvas-document.validator';

const doc = readFileSync(join(__dirname, '../../../../../docs/CANVAS_CONTRATO.md'), 'utf8');
const blocks = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]) as unknown);
const fixture = (n: string): unknown =>
  JSON.parse(readFileSync(join(__dirname, 'fixtures', `${n}.json`), 'utf8')) as unknown;

describe('docs/CANVAS_CONTRATO.md', () => {
  it('traz um JSON por formato, igual à fixture e aceito pelo DTO', async () => {
    expect(blocks).toHaveLength(3);
    const formats = blocks.map((b) => (b as { format: string }).format).sort();
    expect(formats).toEqual(['feed', 'status', 'stories']);
    for (const b of blocks) {
      const f = (b as { format: string }).format;
      expect(b).toEqual(fixture(f));
      await expect(
        parseCanvasDocument(JSON.parse(JSON.stringify(b)) as unknown),
      ).resolves.toBeDefined();
    }
  });
});
