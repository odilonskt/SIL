import express from 'express';
import request from 'supertest';
import { API_CSP_DIRECTIVES, securityHeaders } from './security-headers';

const appFor = (env: string | undefined) => {
  const app = express();
  app.use(securityHeaders(env));
  app.get('/api/v1/x', (_req, res) => res.json({}));
  app.get('/docs', (_req, res) => res.send('swagger'));
  return app;
};

const cspOf = async (env: string | undefined, path: string) =>
  String((await request(appFor(env)).get(path)).headers['content-security-policy']);

describe('securityHeaders (alerta #20, falha fechado)', () => {
  it.each(['production', 'staging', 'development', 'test', undefined, 'qualquer-coisa'])(
    'NODE_ENV=%s: a API responde com CSP restritiva, nosniff e HSTS',
    async (env) => {
      const res = await request(appFor(env)).get('/api/v1/x');
      const csp = String(res.headers['content-security-policy']);
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
      expect(csp).not.toContain('script-src');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['strict-transport-security']).toBeDefined();
    },
  );

  it('as diretivas da API não têm unsafe-*', () => {
    expect(JSON.stringify(API_CSP_DIRECTIVES)).not.toMatch(/unsafe-/);
  });

  it('/docs fora de produção tem CSP própria, sem unsafe-eval nem script inline', async () => {
    const csp = await cspOf('development', '/docs');
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it('em produção (ou sem NODE_ENV) /docs recebe a CSP restritiva da API', async () => {
    expect(await cspOf('production', '/docs')).toContain("default-src 'none'");
    expect(await cspOf(undefined, '/docs')).toContain("default-src 'none'");
  });
});
