import type { NextFunction, Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';

/**
 * Cabeçalhos de segurança da API (alerta #20). Falha fechado: a CSP restritiva vale em qualquer ambiente, inclusive com
 * `NODE_ENV` ausente ou desconhecido; só `/docs` (Swagger UI) ganha uma política própria, e só fora de produção.
 * `useDefaults: false` evita herdar `script-src 'self'`/`style-src 'unsafe-inline'` do helmet numa API que só devolve JSON.
 */
export const API_CSP_DIRECTIVES = {
  defaultSrc: ["'none'"],
  baseUri: ["'none'"],
  formAction: ["'none'"],
  frameAncestors: ["'none'"],
};

const apiHeaders = helmet({
  contentSecurityPolicy: { useDefaults: false, directives: API_CSP_DIRECTIVES },
});

// Swagger UI precisa de script e estilo próprios (mesma origem) e de imagens `data:`; sem `unsafe-eval`.
const docsHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
});

export function securityHeaders(nodeEnv: string | undefined): RequestHandler {
  const docsAllowed = nodeEnv !== undefined && nodeEnv !== 'production';
  return (req: Request, res: Response, next: NextFunction) => {
    const isDocs = req.path === '/docs' || req.path.startsWith('/docs/');
    (docsAllowed && isDocs ? docsHeaders : apiHeaders)(req, res, next);
  };
}
