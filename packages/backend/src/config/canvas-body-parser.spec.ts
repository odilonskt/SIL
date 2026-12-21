import { Controller, INestApplication, Post, RawBody } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash } from 'crypto';
import request from 'supertest';
import { CANVAS_MAX_DOCUMENT_BYTES } from '../modules/canvas/canvas.constants';
import {
  applyBodyParsers,
  CANVAS_BODY_LIMIT_BYTES,
  INVALID_JSON_MESSAGE,
} from './canvas-body-parser';

const DEFAULT_LIMIT_BYTES = 100 * 1024;

// Corpo JSON com exatamente `bytes` bytes (só ASCII), no formato {"pad":"xxx"}.
function jsonBodyOfSize(bytes: number): string {
  const overhead = '{"pad":""}'.length;
  return `{"pad":"${'x'.repeat(bytes - overhead)}"}`;
}

const sha = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

// Rotas mínimas: devolvem o que o parser entregou, como o @RawBody do webhook da Stripe e do Discord fazem.
@Controller()
class ProbeController {
  @Post('webhook')
  webhook(@RawBody() raw: Buffer | undefined) {
    return { hasRaw: Buffer.isBuffer(raw), rawSha: raw ? sha(raw) : null, rawLength: raw?.length };
  }

  @Post('canvas/designs')
  canvas(@RawBody() raw: Buffer | undefined) {
    return { hasRaw: Buffer.isBuffer(raw), rawLength: raw?.length };
  }

  @Post('canvas/designs/:id/duplicate')
  canvasNested() {
    return { ok: true };
  }
}

describe('applyBodyParsers', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
    // Igual ao main.ts: o Nest sobe sem o parser dele e applyBodyParsers registra os do projeto.
    app = moduleRef.createNestApplication({ bodyParser: false });
    applyBodyParsers(app);
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('o limite do canvas é o documento máximo mais a folga do envelope', () => {
    expect(CANVAS_BODY_LIMIT_BYTES).toBeGreaterThan(CANVAS_MAX_DOCUMENT_BYTES);
  });

  describe('JSON malformado', () => {
    it.each(['/api/v1/webhook', '/api/v1/canvas/designs'])(
      '%s responde 400 com texto próprio, sem repetir o corpo',
      async (path) => {
        const res = await http()
          .post(path)
          .set('Content-Type', 'application/json')
          .send('{"senha":"abc\u0001def"');
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(INVALID_JSON_MESSAGE);
        expect(JSON.stringify(res.body)).not.toContain('senha');
      },
    );

    it('canvas aninhado demais mantém a mensagem própria', async () => {
      const deep = `{"document":${'['.repeat(5000)}${']'.repeat(5000)}}`;
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/json')
        .send(deep);
      expect(res.status).toBe(400);
      expect(res.body.message).not.toBe(INVALID_JSON_MESSAGE);
    });
  });

  describe('charset no prefixo do canvas', () => {
    const send = (contentType: string, body: Buffer | string) =>
      http().post('/api/v1/canvas/designs').set('Content-Type', contentType).send(body);

    it('utf-16le = 415', async () => {
      const res = await send(
        'application/json; charset=utf-16le',
        Buffer.from('{"a":1}', 'utf16le'),
      );
      expect(res.status).toBe(415);
    });
    it('utf-8 explícito e sem charset são aceitos', async () => {
      expect((await send('application/json; charset=utf-8', '{"a":1}')).status).toBe(201);
      expect((await send('application/json', '{"a":1}')).status).toBe(201);
    });
  });

  describe('rawBody fora do canvas (webhooks Stripe e Discord)', () => {
    it('entrega os mesmos bytes do corpo application/json, sem normalizar', async () => {
      // Espaços, ordem de chaves, escapes e UTF-8: o que uma re-serialização do objeto parseado alteraria.
      const payload = '{ "type" : 1,\n  "z":"\\u00e7ã\\/",  "a": [1 ,2.0, 3e2] }';
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json')
        .send(payload);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        hasRaw: true,
        rawSha: sha(Buffer.from(payload, 'utf8')),
        rawLength: Buffer.byteLength(payload, 'utf8'),
      });
    });

    it('aceita application/json com charset e mantém o rawBody', async () => {
      const payload = '{"id":"evt_1"}';
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json; charset=utf-8')
        .send(payload);
      expect(res.status).toBe(201);
      expect(res.body.rawSha).toBe(sha(payload));
    });

    it('guarda o rawBody também em application/x-www-form-urlencoded', async () => {
      const payload = 'a=1&b=%C3%A7';
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send(payload);
      expect(res.status).toBe(201);
      expect(res.body.rawSha).toBe(sha(payload));
    });

    it('não lê o corpo de tipos que o parser padrão do Nest também ignorava (text/plain)', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'text/plain')
        .send('{"a":1}');
      expect(res.status).toBe(201);
      expect(res.body.hasRaw).toBe(false);
    });

    it('JSON inválido responde 400, não 500', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json')
        .send('{"a":');
      expect(res.status).toBe(400);
    });
  });

  describe('limite fora do prefixo do canvas (100 KB)', () => {
    it('aceita um corpo de 100 KB exatos', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(DEFAULT_LIMIT_BYTES));
      expect(res.status).toBe(201);
    });

    it('recusa com 413 um corpo JSON de 100 KB + 1 byte', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(DEFAULT_LIMIT_BYTES + 1));
      expect(res.status).toBe(413);
    });

    it('recusa com 413 um corpo JSON de ~200 KB', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(200 * 1024));
      expect(res.status).toBe(413);
    });

    it('recusa com 413 um corpo urlencoded de ~200 KB', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send(`pad=${'x'.repeat(200 * 1024)}`);
      expect(res.status).toBe(413);
    });
  });

  describe('limite no prefixo do canvas (documento 256 KB + envelope)', () => {
    it('aceita um corpo de ~200 KB e guarda o rawBody', async () => {
      const body = jsonBodyOfSize(200 * 1024);
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/json')
        .send(body);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ hasRaw: true, rawLength: body.length });
    });

    it('aceita um corpo no limite exato', async () => {
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(CANVAS_BODY_LIMIT_BYTES));
      expect(res.status).toBe(201);
    });

    it('recusa com 413 um corpo 1 byte acima do limite', async () => {
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(CANVAS_BODY_LIMIT_BYTES + 1));
      expect(res.status).toBe(413);
    });

    it('vale também nas sub-rotas (/:id/duplicate)', async () => {
      const ok = await http()
        .post('/api/v1/canvas/designs/abc/duplicate')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(200 * 1024));
      expect(ok.status).toBe(201);
      const tooBig = await http()
        .post('/api/v1/canvas/designs/abc/duplicate')
        .set('Content-Type', 'application/json')
        .send(jsonBodyOfSize(CANVAS_BODY_LIMIT_BYTES + 1));
      expect(tooBig.status).toBe(413);
    });

    it('recusa com 400 (não 500) um JSON aninhado a dezenas de milhares de níveis que cabe no limite', async () => {
      const levels = 40_000;
      const deep = `{"name":"x","document":${'{"a":'.repeat(levels)}1${'}'.repeat(levels)}}`;
      expect(Buffer.byteLength(deep)).toBeLessThan(CANVAS_BODY_LIMIT_BYTES);
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/json')
        .send(deep);
      expect(res.status).toBe(400);
    });

    it('chaves e colchetes dentro de texto não contam como aninhamento', async () => {
      const text = `{"name":"${'{['.repeat(50_000)}","note":"a\\"${'['.repeat(100)}"}`;
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/json')
        .send(text);
      expect(res.status).toBe(201);
    });

    it('urlencoded no prefixo continua com o limite de 100 KB', async () => {
      const res = await http()
        .post('/api/v1/canvas/designs')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send(`pad=${'x'.repeat(200 * 1024)}`);
      expect(res.status).toBe(413);
    });
  });

  describe('o prefixo do canvas não dá o limite maior a outra rota', () => {
    const big = jsonBodyOfSize(200 * 1024);

    it.each([
      ['segmento parecido', '/api/v1/canvas/designs-evil'],
      ['prefixo mais curto', '/api/v1/canvas'],
      ['canvas dentro de outro caminho', '/api/v1/webhook/canvas/designs'],
      ['barra dupla antes do prefixo', '//api/v1/canvas/designs/../webhook'],
      ['barra dupla no meio', '/api/v1//canvas/designs'],
      ['%2F no lugar da barra', '/api/v1/canvas%2Fdesigns'],
      ['%2F no prefixo inteiro', '/%2Fapi%2Fv1%2Fcanvas%2Fdesigns'],
    ])('%s: 413 ou 404, nunca 2xx', async (_label, path) => {
      const res = await http().post(path).set('Content-Type', 'application/json').send(big);
      expect([413, 404]).toContain(res.status);
    });

    it('/api/v1/webhook com o mesmo corpo continua em 413', async () => {
      const res = await http()
        .post('/api/v1/webhook')
        .set('Content-Type', 'application/json')
        .send(big);
      expect(res.status).toBe(413);
    });

    it('maiúsculas no prefixo casam as duas coisas juntas (parser e rota do canvas), não outra rota', async () => {
      // O roteamento do Express ignora maiúsculas: quem casa o parser maior casa a rota do canvas também.
      const canvas = await http()
        .post('/API/V1/CANVAS/DESIGNS')
        .set('Content-Type', 'application/json')
        .send(big);
      expect(canvas.status).toBe(201);
      expect(canvas.body).toHaveProperty('hasRaw');
      expect(canvas.body).not.toHaveProperty('rawSha');
      // E a rota do webhook em maiúsculas não ganha o limite maior.
      const webhook = await http()
        .post('/API/V1/WEBHOOK')
        .set('Content-Type', 'application/json')
        .send(big);
      expect(webhook.status).toBe(413);
    });

    it('/../ depois do prefixo não alcança a rota do webhook com corpo grande', async () => {
      const res = await http()
        .post('/api/v1/canvas/designs/../webhook')
        .set('Content-Type', 'application/json')
        .send(big);
      expect(res.status).not.toBe(201);
      expect(res.status).not.toBe(200);
    });
  });
});
