import express from 'express';
import request from 'supertest';
import { CLIENT_IP_HEADER, PROXY_SECRET_HEADER, forwardedClientIp } from './forwarded-client-ip';

const SECRET = 's'.repeat(40);
const ALB_IP = '198.51.100.9';

function createApp(secret: string | undefined) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(forwardedClientIp(secret));
  app.get('/ip', (req, res) => {
    res.json({ ip: req.ip });
  });
  return app;
}

const get = (secret: string | undefined, headers: Record<string, string>) =>
  request(createApp(secret))
    .get('/ip')
    .set('X-Forwarded-For', ALB_IP)
    .set(headers)
    .then((res) => res.body.ip as string);

describe('forwardedClientIp', () => {
  it('segredo válido + IP válido: usa o IP encaminhado', async () => {
    expect(
      await get(SECRET, { [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: '203.0.113.7' }),
    ).toBe('203.0.113.7');
    expect(
      await get(SECRET, { [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: '2001:db8::1' }),
    ).toBe('2001:db8::1');
  });

  it.each([
    ['sem segredo', {}],
    ['segredo errado', { [PROXY_SECRET_HEADER]: 'x'.repeat(40) }],
    ['segredo de outro tamanho', { [PROXY_SECRET_HEADER]: 'curto' }],
  ])('%s: ignora o IP encaminhado e mantém o do ALB', async (_name, extra) => {
    expect(await get(SECRET, { ...extra, [CLIENT_IP_HEADER]: '203.0.113.7' })).toBe(ALB_IP);
  });

  it.each(['não-é-ip', '203.0.113.7, 10.0.0.1', '999.1.1.1', ''])(
    'IP inválido "%s": ignora e mantém o do ALB',
    async (bad) => {
      expect(await get(SECRET, { [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: bad })).toBe(
        ALB_IP,
      );
    },
  );

  it('segredo válido sem x-sil-client-ip: mantém o do ALB', async () => {
    expect(await get(SECRET, { [PROXY_SECRET_HEADER]: SECRET })).toBe(ALB_IP);
  });

  it('recurso desligado (sem segredo configurado): ignora mesmo com headers "corretos"', async () => {
    expect(
      await get(undefined, { [PROXY_SECRET_HEADER]: '', [CLIENT_IP_HEADER]: '203.0.113.7' }),
    ).toBe(ALB_IP);
    expect(
      await get(undefined, { [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: '203.0.113.7' }),
    ).toBe(ALB_IP);
  });
});
