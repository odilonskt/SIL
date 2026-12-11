import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';
import { timingSafeStringEqual } from '../modules/shared/crypto/timing-safe-equal';

export const PROXY_SECRET_HEADER = 'x-sil-proxy-secret';
export const CLIENT_IP_HEADER = 'x-sil-client-ip';

const single = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined;

/**
 * O front (Worker da Cloudflare) repassa /api/v1/* ao ALB, então req.ip viria sempre como o IP de saída da
 * Cloudflare. O Worker manda o IP real em x-sil-client-ip junto com um segredo compartilhado; só com o segredo
 * certo e um IP válido o req.ip (usado por @Ip(), throttler, auditoria) passa a ser esse IP. Qualquer outra
 * requisição (webhooks, API key, MCP) segue com o IP que o ALB vê. Sem segredo configurado, não faz nada.
 */
export function forwardedClientIp(secret: string | undefined) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (secret) {
      const sent = single(req.headers[PROXY_SECRET_HEADER]);
      const ip = single(req.headers[CLIENT_IP_HEADER])?.trim();
      if (sent && ip && isIP(ip) && timingSafeStringEqual(sent, secret)) {
        // req.ip é um getter do protótipo do Express; a propriedade própria vale só para esta requisição.
        Object.defineProperty(req, 'ip', { value: ip, configurable: true, enumerable: true });
      }
    }
    next();
  };
}
