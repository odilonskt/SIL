import type { Request, Response } from 'express';
import { API_CSP_DIRECTIVES, createSecurityHeaders, isSwaggerEnabled } from './security-headers';

function run(nodeEnv: string | undefined, path: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const res = {
    setHeader: (name: string, value: string) => {
      headers[name.toLowerCase()] = String(value);
    },
    getHeader: (name: string) => headers[name.toLowerCase()],
    removeHeader: (name: string) => {
      delete headers[name.toLowerCase()];
    },
  };
  const next = jest.fn();
  createSecurityHeaders(nodeEnv)({ path } as Request, res as unknown as Response, next);
  expect(next).toHaveBeenCalledWith();
  return headers;
}

describe('createSecurityHeaders (#811): falha fechado', () => {
  it.each(['production', 'staging', undefined, 'qualquer-coisa'])(
    'NODE_ENV=%s: a API tem CSP restritiva, nosniff e HSTS',
    (env) => {
      const headers = run(env, '/api/v1/auth/me');
      const csp = headers['content-security-policy'];

      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("base-uri 'none'");
      expect(csp).toContain("form-action 'none'");
      expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|script-src/);
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['strict-transport-security']).toContain('max-age=');
    },
  );

  it('as diretivas da API não têm unsafe-*', () => {
    expect(JSON.stringify(API_CSP_DIRECTIVES)).not.toMatch(/unsafe-/);
  });

  it.each(['production', 'staging', undefined])('NODE_ENV=%s: /docs NÃO ganha CSP larga', (env) => {
    expect(isSwaggerEnabled(env)).toBe(false);
    expect(run(env, '/docs')['content-security-policy']).toContain("default-src 'none'");
  });

  it.each(['development', 'test'])(
    'NODE_ENV=%s: só /docs tem CSP própria; a API segue restritiva',
    (env) => {
      const docs = run(env, '/docs/swagger-ui-init.js');
      expect(isSwaggerEnabled(env)).toBe(true);
      expect(docs['content-security-policy']).toContain("script-src 'self'");
      expect(docs['content-security-policy']).not.toContain("script-src 'self' 'unsafe-inline'");
      expect(docs['content-security-policy']).not.toContain('unsafe-eval');
      expect(docs['content-security-policy']).not.toContain('upgrade-insecure-requests');
      expect(docs['x-content-type-options']).toBe('nosniff');

      expect(run(env, '/api/v1/products')['content-security-policy']).toContain(
        "default-src 'none'",
      );
    },
  );
});
