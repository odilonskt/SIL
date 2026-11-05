import type { NestExpressApplication } from '@nestjs/platform-express';

// Nunca `true`: confiaria em qualquer X-Forwarded-For e permitiria forjar o IP.
// 0 (padrão) ignora o cabeçalho; N confia só nos N proxies mais próximos.
export function applyTrustProxy(app: NestExpressApplication, hops: number): void {
  app.set('trust proxy', hops);
}
