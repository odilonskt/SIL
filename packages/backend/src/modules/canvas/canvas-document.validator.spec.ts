import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  CANVAS_MAX_DOCUMENT_BYTES,
  CANVAS_MAX_LAYERS,
  CANVAS_TOO_LARGE_CODE,
} from './canvas.constants';
import { parseCanvasDocument } from './canvas-document.validator';
import { CanvasDocumentDto } from './dto/canvas-document.dto';

type Json = Record<string, unknown>;

const load = (name: string): Json =>
  JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8')) as Json;

const layersOf = (doc: Json): Json[] => doc.layers as Json[];
const clone = (doc: Json): Json => JSON.parse(JSON.stringify(doc)) as Json;
const textLayer = (id: string, text = 'oi'): Json => ({
  id,
  type: 'text',
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  rotation: 0,
  opacity: 1,
  zIndex: 0,
  aiGenerated: false,
  text,
  fontFamily: 'Inter',
  fontSize: 20,
  color: '#000000',
  align: 'left',
});

async function rejects(raw: unknown): Promise<BadRequestException> {
  try {
    await parseCanvasDocument(raw);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return e as BadRequestException;
  }
  throw new Error('esperava recusa (400)');
}

describe('parseCanvasDocument', () => {
  it.each(['feed', 'stories', 'status'])('aceita a fixture válida de %s', async (name) => {
    const dto = await parseCanvasDocument(load(name));
    expect(dto.format).toBe(name);
  });

  it('aceita lista de camadas vazia', async () => {
    const doc = { ...load('feed'), layers: [] };
    await expect(parseCanvasDocument(doc)).resolves.toBeDefined();
  });

  it('recusa corpo que não é objeto', async () => {
    await rejects([]);
    await rejects(null);
  });

  it('recusa formato fora da lista', async () => {
    await rejects({ ...load('feed'), format: 'banner' });
  });

  it('recusa version diferente de 1', async () => {
    await rejects({ ...load('feed'), version: 2 });
  });

  it('recusa width/height diferentes do formato', async () => {
    await rejects({ ...load('feed'), width: 1920 });
    await rejects({ ...load('stories'), height: 1080 });
  });

  it('recusa documento sem width/height', async () => {
    const doc = load('feed');
    delete doc.width;
    await rejects(doc);
  });

  it('aceita 30 camadas e recusa 31', async () => {
    const ok = {
      ...load('feed'),
      layers: Array.from({ length: CANVAS_MAX_LAYERS }, (_, i) => textLayer(`l${i}`)),
    };
    await expect(parseCanvasDocument(ok)).resolves.toBeDefined();
    const bad = {
      ...load('feed'),
      layers: Array.from({ length: CANVAS_MAX_LAYERS + 1 }, (_, i) => textLayer(`l${i}`)),
    };
    await rejects(bad);
  });

  it('recusa documento acima de 256 KB com código estável', async () => {
    const big = 'a'.repeat(250);
    const layers = Array.from({ length: 30 }, (_, i) => textLayer(`l${i}`, big));
    const doc = { ...load('feed'), layers, padding: 'x'.repeat(CANVAS_MAX_DOCUMENT_BYTES) };
    const err = await rejects(doc);
    expect((err.getResponse() as { code: string }).code).toBe(CANVAS_TOO_LARGE_CODE);
  });

  it('recusa image com url, src ou base64', async () => {
    for (const extra of [
      { url: 'https://x.com/a.png' },
      { src: 'https://x.com/a.png' },
      { base64: 'AAAA' },
    ]) {
      const doc = clone(load('feed'));
      Object.assign(layersOf(doc)[0], extra);
      await rejects(doc);
    }
  });

  it('recusa logo com src ou base64', async () => {
    for (const extra of [{ src: 'https://x.com/a.png' }, { base64: 'AAAA' }]) {
      const doc = clone(load('feed'));
      Object.assign(layersOf(doc)[1], extra);
      await rejects(doc);
    }
  });

  it('recusa image sem uploadId e com uploadId não UUID', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[0].uploadId = 'nao-e-uuid';
    await rejects(doc);
    delete layersOf(doc)[0].uploadId;
    await rejects(doc);
  });

  it('recusa camada sem aiGenerated ou com aiGenerated não boolean', async () => {
    const doc = clone(load('feed'));
    delete layersOf(doc)[2].aiGenerated;
    await rejects(doc);
    layersOf(doc)[2].aiGenerated = 'false';
    await rejects(doc);
  });

  it('recusa type desconhecido', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[2].type = 'video';
    await rejects(doc);
  });

  it('recusa propriedade extra na raiz e dentro de camada', async () => {
    await rejects({ ...load('feed'), extra: 1 });
    const doc = clone(load('feed'));
    layersOf(doc)[2].extra = 1;
    await rejects(doc);
  });

  it('recusa cor inválida e fonte fora da lista', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[2].color = 'red';
    await rejects(doc);
    layersOf(doc)[2].color = '#111111';
    layersOf(doc)[2].fontFamily = 'Comic Sans';
    await rejects(doc);
    const badge = clone(load('feed'));
    layersOf(badge)[3].backgroundColor = '#FFF';
    await rejects(badge);
  });

  it('recusa id duplicado e id fora do padrão', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[1].id = 'produto';
    await rejects(doc);
    const bad = clone(load('feed'));
    layersOf(bad)[0].id = 'a b!';
    await rejects(bad);
  });

  it('mantém variável desconhecida como texto', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[2].text = '{{desconhecida}}';
    await expect(parseCanvasDocument(doc)).resolves.toBeDefined();
  });

  it('não vaza detalhe interno na mensagem', async () => {
    const err = await rejects({ ...load('feed'), format: 'banner' });
    expect((err.getResponse() as { message: string }).message).toMatch(/inválido/);
  });
});

describe('parseCanvasDocument: endurecimento (#862)', () => {
  const withText = (text: string): Json => {
    const doc = clone(load('feed'));
    layersOf(doc)[2].text = text;
    return doc;
  };
  const withBadge = (text: string): Json => {
    const doc = clone(load('feed'));
    layersOf(doc)[3].text = text;
    return doc;
  };

  describe('poluição de protótipo', () => {
    afterEach(() => {
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it.each(['__proto__', 'constructor', 'prototype'])('recusa a chave %s na raiz', async (key) => {
      const doc = JSON.parse(
        JSON.stringify(load('feed')).replace(/^\{/, `{"${key}":{"polluted":true},`),
      ) as unknown;
      await rejects(doc);
    });

    it.each(['__proto__', 'constructor', 'prototype'])(
      'recusa a chave %s na camada',
      async (key) => {
        const json = JSON.stringify(load('feed')).replace(
          '"type":"text"',
          `"type":"text","${key}":{"polluted":true}`,
        );
        await rejects(JSON.parse(json));
      },
    );

    it('recusa a chave perigosa mesmo aninhada fora da camada', async () => {
      const doc = clone(load('feed'));
      layersOf(doc)[2].color = JSON.parse('{"__proto__":{"polluted":true}}');
      await rejects(doc);
    });

    it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', '__defineGetter__'])(
      'recusa id de camada %s',
      async (id) => {
        const doc = clone(load('feed'));
        layersOf(doc)[2].id = id;
        await rejects(doc);
      },
    );
  });

  describe('números', () => {
    const fields: Array<[number, string]> = [
      [0, 'x'],
      [0, 'width'],
      [0, 'rotation'],
      [0, 'opacity'],
      [0, 'zIndex'],
      [2, 'fontSize'],
      [3, 'fontSize'],
    ];

    it.each([NaN, Infinity, -Infinity])('recusa %p em qualquer campo numérico', async (bad) => {
      for (const [index, field] of fields) {
        const doc = clone(load('feed'));
        layersOf(doc)[index][field] = bad;
        await rejects(doc);
      }
      await rejects({ ...load('feed'), width: bad });
    });

    it('recusa número como texto, lista, objeto, booleano e null', async () => {
      for (const bad of ['100', '1e2', ' 100', [100], { v: 100 }, true, null]) {
        for (const [index, field] of fields) {
          const doc = clone(load('feed'));
          layersOf(doc)[index][field] = bad;
          await rejects(doc);
        }
      }
      await rejects({ ...load('feed'), version: '1' });
      await rejects({ ...load('feed'), width: '1080' });
    });

    it('recusa inteiro fracionário e fora da faixa', async () => {
      for (const [field, value] of [
        ['x', 1.5],
        ['width', 0],
        ['zIndex', 1000],
        ['opacity', 1.01],
        ['rotation', -361],
      ] as const) {
        const doc = clone(load('feed'));
        layersOf(doc)[2][field] = value;
        await rejects(doc);
      }
    });
  });

  describe('texto puro', () => {
    it.each([
      ['NUL', 'a\u0000b'],
      ['BEL', 'a\u0007b'],
      ['ESC', 'a\u001bb'],
      ['tab', 'a\tb'],
      ['CR', 'a\rb'],
      ['DEL', 'a\u007fb'],
      ['C1 NEL', 'a\u0085b'],
      ['soft hyphen', 'a\u00adb'],
      ['zero-width space', 'a\u200bb'],
      ['zero-width non-joiner', 'a\u200cb'],
      ['LRM', 'a\u200eb'],
      ['RLO (bidi)', 'a\u202eb'],
      ['isolate bidi', 'a\u2066b'],
      ['word joiner', 'a\u2060b'],
      ['BOM', '\ufeffa'],
      ['separador de linha', 'a\u2028b'],
      ['ZWJ solto', 'a\u200db'],
      ['ZWJ no início', '\u200d'],
      ['surrogate solto (alto)', 'a\ud800b'],
      ['surrogate solto (baixo)', 'a\udc00b'],
      ['só espaços', '   '],
      ['só espaço e quebra', ' \n '],
    ])('recusa em text e em price_badge: %s', async (_name, text) => {
      await rejects(withText(text));
      await rejects(withBadge(text));
    });

    it('aceita acentos, emoji, emoji composto (ZWJ) e variação de emoji', async () => {
      for (const text of [
        'Promoção: R$ 29,90 ação',
        '🔥 Oferta 🔥',
        '👨\u200d👩\u200d👧',
        '❤️',
        '🇧🇷',
      ]) {
        await expect(parseCanvasDocument(withText(text))).resolves.toBeDefined();
        await expect(parseCanvasDocument(withBadge(text))).resolves.toBeDefined();
      }
    });

    it('aceita \\n no text, mas não no price_badge', async () => {
      await expect(parseCanvasDocument(withText('linha 1\nlinha 2'))).resolves.toBeDefined();
      await rejects(withBadge('linha 1\nlinha 2'));
    });

    it('não interpreta HTML: o texto fica literal e é aceito como texto', async () => {
      const dto = await parseCanvasDocument(withText('<b>oi</b> & {{titulo}}'));
      expect((dto.layers[2] as unknown as { text: string }).text).toBe('<b>oi</b> & {{titulo}}');
    });

    it('recusa text acima de 280 e badge acima de 40', async () => {
      await rejects(withText('a'.repeat(281)));
      await rejects(withBadge('a'.repeat(41)));
    });
  });

  describe('custo da validação (DoS)', () => {
    it('não serializa nem transforma uma lista de 1 milhão de camadas', async () => {
      const doc = { ...load('feed'), layers: new Array(1_000_000).fill(textLayer('a')) };
      const spy = jest.spyOn(JSON, 'stringify');
      try {
        await rejects(doc);
        expect(spy.mock.calls.some(([arg]) => arg === doc)).toBe(false);
      } finally {
        spy.mockRestore();
      }
    });

    it('recusa aninhamento profundo sem estourar a pilha', async () => {
      let deep: unknown = 1;
      for (let i = 0; i < 100_000; i++) deep = { a: deep };
      await rejects({ ...load('feed'), extra: deep });
      let deepList: unknown = 1;
      for (let i = 0; i < 100_000; i++) deepList = [deepList];
      await rejects({ ...load('feed'), layers: deepList });
    });

    it('recusa objeto com 1 milhão de chaves cedo', async () => {
      const keys: Json = {};
      for (let i = 0; i < 100_000; i++) keys[`k${i}`] = 1;
      await rejects({ ...load('feed'), ...keys });
    });

    it('recusa referência circular, bigint, função, undefined e objeto não simples', async () => {
      const circular: Json = { ...load('feed') };
      circular.self = circular;
      await rejects(circular);
      await rejects({ ...load('feed'), extra: BigInt(1) });
      await rejects({ ...load('feed'), extra: () => 1 });
      await rejects({ ...load('feed'), extra: undefined });
      await rejects({ ...load('feed'), extra: new Date() });
      await rejects(new Map());
    });

    it('recusa getter e toJSON (o que seria serializado não é o que foi validado)', async () => {
      const getter = clone(load('feed'));
      Object.defineProperty(getter, 'version', { get: () => 1, enumerable: true });
      await rejects(getter);
      await rejects({ ...load('feed'), toJSON: () => ({}) });
    });

    it('um texto de 300 KB numa camada vira "grande demais" sem validar o resto', async () => {
      const doc = clone(load('feed'));
      layersOf(doc)[2].text = 'a'.repeat(300 * 1024);
      const err = await rejects(doc);
      expect((err.getResponse() as { code: string }).code).toBe(CANVAS_TOO_LARGE_CODE);
    });
  });

  describe('resposta de erro', () => {
    const body = (e: BadRequestException): string => JSON.stringify(e.getResponse());

    it('não ecoa valor enviado, nome de propriedade desconhecida nem texto do usuário', async () => {
      const marker = 'SEGREDO_<script>alert(1)</script>';
      const doc = clone(load('feed'));
      layersOf(doc)[2].text = `a\u0000${marker}`;
      layersOf(doc)[2].color = marker;
      layersOf(doc)[2].fontFamily = marker;
      layersOf(doc)[2][`prop_${marker}`] = marker;
      const err = await rejects({ ...doc, format: marker, [`raiz_${marker}`]: marker });
      expect(body(err)).not.toContain('SEGREDO');
      expect(body(err)).not.toContain('script');
    });

    it('não vaza target, value, mensagens do class-validator nem nome de classe', async () => {
      const err = await rejects({ ...load('feed'), format: 'banner', width: 1 });
      const text = body(err);
      expect(text).not.toMatch(/banner|CanvasDocumentDto|CanvasLayer|must be|should not exist/);
      const details = (err.getResponse() as { details: Array<{ path: string; rules: string[] }> })
        .details;
      for (const d of details) expect(Object.keys(d).sort()).toEqual(['path', 'rules']);
    });

    it('troca o nome da propriedade desconhecida por * e mantém o caminho do pai', async () => {
      const doc = clone(load('feed'));
      layersOf(doc)[0].url = 'https://x.com/a.png';
      const err = await rejects(doc);
      const details = (err.getResponse() as { details: Array<{ path: string; rules: string[] }> })
        .details;
      expect(details).toContainEqual({ path: 'layers.0.*', rules: ['whitelistValidation'] });
    });
  });
});

const BAD_LAYERS: Array<[string, unknown[]]> = [
  ['[null]', [null]],
  ['[[]]', [[]]],
  ['[1]', [1]],
  ['["x"]', ['x']],
  ['[[], camada válida]', [[], textLayer('a')]],
  ['[[[]]]', [[[]]]],
];
const INVISIBLE = ['͏', 'ᅟ', 'ᅠ', 'ㅤ', 'ﾠ', '⠀', '\u{e0041}', '\u{e007f}'];

describe('layers que não são objetos (#862)', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  it.each(BAD_LAYERS)('função recusa %s com 400', async (_n, layers) => {
    const e = await rejects({ ...load('feed'), layers });
    expect((e.getResponse() as { code: string }).code).toBe('CANVAS_DOCUMENT_INVALID');
  });
  it.each(BAD_LAYERS)('pipe global recusa %s com 400, sem TypeError', async (_n, layers) => {
    await expect(
      pipe.transform({ ...load('feed'), layers }, { type: 'body', metatype: CanvasDocumentDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('caracteres invisíveis extras (#862)', () => {
  it.each(INVISIBLE)('recusa %j no texto', async (ch) => {
    await rejects({ ...load('feed'), layers: [textLayer('a', `a${ch}b`)] });
  });
  it.each(INVISIBLE)('texto só de %j não conta como visível', async (ch) => {
    await rejects({ ...load('feed'), layers: [textLayer('a', `${ch} ${ch}`)] });
  });
});

describe('CanvasDocumentDto com o ValidationPipe global (opções de main.ts)', () => {
  // Mesmas opções de main.ts: sem enableImplicitConversion, então "100" nunca vira 100.
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  const run = (body: unknown): Promise<unknown> =>
    pipe.transform(body, { type: 'body', metatype: CanvasDocumentDto });

  it('não converte número escrito como texto', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[2].fontSize = '20';
    await expect(run(doc)).rejects.toBeInstanceOf(BadRequestException);
    const layer = clone(load('feed'));
    layersOf(layer)[2].opacity = '1';
    await expect(run(layer)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recusa NaN, Infinity e texto com controle ou zero-width', async () => {
    const nan = clone(load('feed'));
    layersOf(nan)[2].x = NaN;
    await expect(run(nan)).rejects.toBeInstanceOf(BadRequestException);
    const inf = clone(load('feed'));
    layersOf(inf)[2].rotation = Infinity;
    await expect(run(inf)).rejects.toBeInstanceOf(BadRequestException);
    const ctl = clone(load('feed'));
    layersOf(ctl)[2].text = 'a\u200bb';
    await expect(run(ctl)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recusa id de camada herdado de Object.prototype', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[2].id = 'constructor';
    await expect(run(doc)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('preserva type e instancia a subclasse', async () => {
    const out = (await run(load('feed'))) as CanvasDocumentDto;
    expect(out.layers.map((l) => l.type)).toEqual(['image', 'logo', 'text', 'price_badge']);
  });

  it('recusa propriedade extra aninhada com 400', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[0].url = 'https://x.com/a.png';
    await expect(run(doc)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recusa type desconhecido e width errado com 400', async () => {
    const doc = clone(load('feed'));
    layersOf(doc)[0].type = 'video';
    await expect(run(doc)).rejects.toBeInstanceOf(BadRequestException);
    await expect(run({ ...load('feed'), width: 1 })).rejects.toBeInstanceOf(BadRequestException);
  });

  // Guarda de regressão: o mapa de tipos não pode resolver nomes herdados de Object.prototype.
  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'recusa type %s com 400 no pipe e na função',
    async (type) => {
      const doc = clone(load('feed'));
      layersOf(doc)[0].type = type;
      await expect(run(clone(doc))).rejects.toBeInstanceOf(BadRequestException);
      await expect(parseCanvasDocument(clone(doc))).rejects.toBeInstanceOf(BadRequestException);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    },
  );
});
