import express from 'express';
import helmet from 'helmet';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { uploadsStaticOptions } from './static-assets';

describe('uploadsStaticOptions', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'uploads-'));
    mkdirSync(join(dir, 'avatars'));
    writeFileSync(join(dir, 'avatars', 'a.png'), Buffer.from([0x89, 0x50]));
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  // Mesma ordem do main.ts: helmet primeiro, estático depois.
  const build = () => {
    const app = express();
    app.use(helmet());
    app.use(
      uploadsStaticOptions.prefix,
      express.static(dir, { setHeaders: uploadsStaticOptions.setHeaders }),
    );
    return app;
  };

  it('/uploads/avatars/* traz nosniff e CORP cross-origin', async () => {
    const res = await request(build()).get('/uploads/avatars/a.png').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['content-type']).toMatch(/image\/png/);
  });

  it('com o helmet antes, os demais headers de segurança também chegam', async () => {
    const res = await request(build()).get('/uploads/avatars/a.png');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('o setHeaders por si só já define nosniff (não depende do helmet)', () => {
    const set = jest.fn();
    uploadsStaticOptions.setHeaders({ setHeader: set } as never);
    expect(set).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(set).toHaveBeenCalledWith('Cross-Origin-Resource-Policy', 'cross-origin');
  });
});
