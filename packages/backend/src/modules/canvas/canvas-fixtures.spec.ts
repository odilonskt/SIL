import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { parseCanvasDocument } from './canvas-document.validator';

const API_DIR = join(__dirname, 'fixtures', 'api');
const MODULE_DIR = __dirname;
const DOC = readFileSync(join(__dirname, '../../../../../docs/CANVAS_CONTRATO.md'), 'utf8');

// operação -> arquivos esperados (o prefixo é o status). Falta ou sobra de arquivo quebra.
const MATRIX: Record<string, string[]> = {
  'designs-list': ['200-ok', '400-invalid-format', '429-throttled'],
  'designs-create': [
    '201-created',
    '400-invalid-document',
    '400-too-large',
    '403-plan-limit',
    '404-upload-not-found',
    '413-payload-too-large',
    '429-throttled',
  ],
  'designs-get': ['200-ok', '400-invalid-id', '404-not-found', '429-throttled'],
  'designs-update': [
    '200-ok',
    '400-invalid-document',
    '400-too-large',
    '404-not-found',
    '413-payload-too-large',
    '429-throttled',
  ],
  'designs-delete': ['204-deleted', '404-not-found', '429-throttled'],
  'designs-duplicate': ['201-created', '403-plan-limit', '404-not-found', '429-throttled'],
  'uploads-create': [
    '201-created',
    '400-rights-not-confirmed',
    '400-type-not-allowed',
    '403-upload-limit',
    '413-too-large',
    '429-throttled',
  ],
  'uploads-url': ['200-ok', '404-not-found', '429-throttled'],
  'uploads-delete': ['204-deleted', '404-not-found', '409-in-use', '429-throttled'],
  'uploads-file': ['403-expired-or-tampered', '429-throttled'],
  'ai-suggest': [
    '200-ok',
    '400-invalid-input',
    '400-no-valid-variation',
    '403-monthly-quota',
    '403-plan-without-ai',
    '404-product-not-found',
    '429-throttled',
  ],
  'exports-create': [
    '200-already-pending',
    '202-queued',
    '404-not-found',
    '429-busy',
    '429-throttled',
  ],
  'exports-get': [
    '200-done',
    '200-expired',
    '200-failed',
    '200-processing',
    '200-queued',
    '404-not-found',
    '429-throttled',
  ],
  'templates-save': ['201-created', '404-not-found', '409-template-limit', '429-throttled'],
  'templates-list': ['200-ok', '400-invalid-format', '429-throttled'],
  'templates-delete': ['204-deleted', '404-not-found', '429-throttled'],
  'templates-use': [
    '201-created',
    '400-text-too-long',
    '400-variable-missing',
    '403-plan-limit',
    '404-not-found',
    '404-product-not-found',
    '429-throttled',
  ],
};

interface Fixture {
  op: string;
  name: string;
  data: { request?: { method?: string; path?: string }; status?: number; body?: unknown };
}

const fixtures: Fixture[] = Object.keys(MATRIX).flatMap((op) => {
  const dir = join(API_DIR, op);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({
      op,
      name: f.replace(/\.json$/, ''),
      data: JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture['data'],
    }));
});

const FORBIDDEN_KEYS = /^(userid|email|storagekey|password|senha|token|secret|hash)$/i;

function walk(
  value: unknown,
  visit: (key: string | null, v: unknown) => void,
  key: string | null = null,
): void {
  visit(key, value);
  if (Array.isArray(value)) value.forEach((v) => walk(v, visit, null));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) walk(v, visit, k);
  }
}

// Exemplos de requisição propositalmente inválidos: o documento deles não precisa passar no DTO.
const INVALID_REQUEST_FIXTURES = new Set([
  '400-invalid-document',
  '400-too-large',
  '413-payload-too-large',
]);

function documentsOf(f: Fixture): unknown[] {
  const out: unknown[] = [];
  const request = f.data.request as { body?: { document?: unknown } } | undefined;
  const sent = request?.body?.document;
  if (sent && typeof sent === 'object' && !INVALID_REQUEST_FIXTURES.has(f.name)) out.push(sent);
  const body = f.data.body as Record<string, unknown> | null;
  if (!body || f.data.status! >= 400) return out;
  const collect = (o: unknown): void => {
    if (o && typeof o === 'object' && 'document' in o)
      out.push((o as { document: unknown }).document);
  };
  collect(body);
  for (const key of ['items', 'variations']) {
    const list = body[key];
    if (Array.isArray(list)) list.forEach(collect);
  }
  return out;
}

describe('fixtures da API do canvas', () => {
  it('as pastas são exatamente as operações da matriz', () => {
    expect(
      readdirSync(API_DIR)
        .filter((f) => statSync(join(API_DIR, f)).isDirectory())
        .sort(),
    ).toEqual(Object.keys(MATRIX).sort());
  });

  it.each(Object.entries(MATRIX))('%s tem os arquivos esperados', (op, names) => {
    const dir = join(API_DIR, op);
    expect(existsSync(dir)).toBe(true);
    expect(
      readdirSync(dir)
        .map((f) => f.replace(/\.json$/, ''))
        .sort(),
    ).toEqual([...names].sort());
  });

  describe.each(fixtures.map((f) => [`${f.op}/${f.name}`, f] as const))('%s', (_label, f) => {
    it('envelope: status igual ao prefixo do nome, request com método e caminho', () => {
      expect(f.data.status).toBe(Number(f.name.split('-')[0]));
      expect(typeof f.data.request?.method).toBe('string');
      expect(f.data.request?.path).toMatch(/^\/canvas\//);
      expect('body' in f.data).toBe(true);
    });

    it('erro traz message não vazia, sem stack, e statusCode coerente', () => {
      const status = f.data.status!;
      if (status < 400) return;
      const body = f.data.body as {
        statusCode?: number;
        message?: unknown;
        code?: unknown;
        details?: unknown;
      };
      const message = Array.isArray(body.message) ? body.message : [body.message];
      expect(message.length).toBeGreaterThan(0);
      for (const m of message) {
        expect(typeof m).toBe('string');
        expect((m as string).trim().length).toBeGreaterThan(0);
      }
      expect(JSON.stringify(body)).not.toMatch(/stack|trace|prisma/i);
      const isCanvasCode = typeof body.code === 'string' && body.code.startsWith('CANVAS_');
      if (isCanvasCode) {
        expect(body.statusCode).toBeUndefined(); // o filtro global devolve o objeto da BadRequestException como está
      } else {
        expect(body.statusCode).toBe(status);
      }
      if (status === 400 && f.name.includes('invalid-document')) {
        expect(body.code).toBe('CANVAS_DOCUMENT_INVALID');
        expect(Array.isArray(body.details)).toBe(true);
        for (const d of body.details as { path: unknown; rules: unknown }[]) {
          expect(typeof d.path).toBe('string');
          expect(Array.isArray(d.rules)).toBe(true);
        }
      }
      if (f.name === '400-too-large') expect(body.code).toBe('CANVAS_DOCUMENT_TOO_LARGE');
    });

    it('todo document passa em parseCanvasDocument', async () => {
      for (const d of documentsOf(f)) {
        await expect(
          parseCanvasDocument(JSON.parse(JSON.stringify(d)) as unknown),
        ).resolves.toBeDefined();
      }
    });

    it('privacidade: sem chave ou valor sensível e URLs só em api.example.com', () => {
      walk(f.data, (key, v) => {
        if (key) expect(key).not.toMatch(FORBIDDEN_KEYS);
        if (typeof v === 'string') {
          if (/^https?:\/\//.test(v)) expect(new URL(v).host).toBe('api.example.com');
          if (!/^\(.*\)$/.test(v)) expect(v).not.toMatch(/eyJ|Bearer|@/);
        }
      });
    });
  });

  it('ai-suggest só devolve text e price_badge com aiGenerated true e 1 a 3 variações', () => {
    const ok = fixtures.find((f) => f.op === 'ai-suggest' && f.name === '200-ok')!;
    const { variations } = ok.data.body as {
      variations: { document: { layers: Record<string, unknown>[] } }[];
    };
    expect(variations.length).toBeGreaterThanOrEqual(1);
    expect(variations.length).toBeLessThanOrEqual(3);
    for (const v of variations) {
      expect(v.document.layers.length).toBeGreaterThan(0);
      for (const l of v.document.layers) {
        expect(['text', 'price_badge']).toContain(l.type);
        expect(l.aiGenerated).toBe(true);
      }
    }
  });

  it('upload e exportação não vazam storageKey e usam URL assinada falsa', () => {
    const up = fixtures.find((f) => f.op === 'uploads-create' && f.name === '201-created')!;
    expect(Object.keys(up.data.body as object).sort()).toEqual(
      ['expiresAt', 'height', 'id', 'mimeType', 'sizeBytes', 'url', 'width'].sort(),
    );
    const done = fixtures.find((f) => f.op === 'exports-get' && f.name === '200-done')!;
    expect(done.data.body).toMatchObject({ status: 'done' });
  });

  it('o sucesso de delete não tem corpo', () => {
    const del = fixtures.find((f) => f.op === 'designs-delete' && f.name === '204-deleted')!;
    expect(del.data.body).toBeNull();
  });

  it('sem mock em produção: nenhum controller/rota com mock ou fixture e nenhum import das fixtures fora de spec', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? files(p) : [p];
      });
    const ts = files(MODULE_DIR).filter((p) => p.endsWith('.ts'));
    for (const p of ts.filter((f) => /\.controller\.ts$/.test(f))) {
      expect(p).not.toMatch(/mock|fixture/i);
      expect(readFileSync(p, 'utf8')).not.toMatch(
        /@(Controller|Get|Post|Patch|Put|Delete)\([^)]*(mock|fixture)/i,
      );
    }
    for (const p of ts.filter((f) => !f.endsWith('.spec.ts'))) {
      expect(readFileSync(p, 'utf8')).not.toMatch(/fixtures\/api/);
    }
  });

  it('cada operação aparece na tabela de rotas do doc', () => {
    const section = DOC.slice(DOC.indexOf('## Rotas da API (planejadas)'));
    expect(section.length).toBeGreaterThan(0);
    for (const op of Object.keys(MATRIX)) expect(section).toContain(`\`${op}\``);
  });
});
