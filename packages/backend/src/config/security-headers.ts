import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { isLocalEnv } from './node-env';

/**
 * Cabeçalhos de segurança da API (#811). A CSP restritiva vale para TODO ambiente; só `development`/`test` ganham
 * uma CSP própria e mais larga, e apenas na rota `/docs` (Swagger UI). `NODE_ENV` ausente, `staging` ou qualquer
 * valor inesperado cai no caso fechado, sem `/docs`.
 */
// `base-uri` e `form-action` não herdam de `default-src`: ficam explícitos (alerta #20 do code scanning).
export const API_CSP_DIRECTIVES = {
  defaultSrc: ["'none'"],
  baseUri: ["'none'"],
  formAction: ["'none'"],
  frameAncestors: ["'none'"],
};

const apiHelmet = helmet({
  contentSecurityPolicy: { useDefaults: false, directives: API_CSP_DIRECTIVES },
});

// Swagger UI: scripts e estilos do próprio servidor (estilo inline do tema), imagens `data:`. Sem
// upgrade-insecure-requests (quebraria o http://localhost) e sem nada de terceiros.
const docsHelmet = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
});

export const isSwaggerEnabled = (nodeEnv: string | undefined): boolean => isLocalEnv(nodeEnv);

export function createSecurityHeaders(nodeEnv: string | undefined): RequestHandler {
  const docsAllowed = isSwaggerEnabled(nodeEnv);
  return (req, res, next) =>
    (docsAllowed && (req.path === '/docs' || req.path.startsWith('/docs/'))
      ? docsHelmet
      : apiHelmet)(req, res, next);
}
