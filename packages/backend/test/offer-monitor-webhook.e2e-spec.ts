// E2E do webhook do monitor de ofertas com banco e Redis REAIS, pelo HTTP de verdade (AppModule, corpo cru, HMAC).
// Só roda com Postgres e Redis descartáveis (migrations aplicadas):
//   QA_REAL_DB_URL=postgresql://postgres:x@127.0.0.1:55433/postgres REDIS_URL=redis://127.0.0.1:56390 \
//   DATABASE_URL=$QA_REAL_DB_URL JWT_SECRET=<32+ chars> CREDENTIAL_ENCRYPTION_KEY=<qualquer> \
//   yarn test:e2e offer-monitor-webhook
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '../generated/prisma/client';
import { AppModule } from '../src/app.module';
import { CredentialCryptoService } from '../src/modules/shared/crypto/credential-crypto.service';
import { groupPayload, signOmni } from '../src/modules/offer-monitor/testing/fixtures';

const dbUrl = process.env.QA_REAL_DB_URL;
const enabled = Boolean(dbUrl && process.env.REDIS_URL && process.env.CREDENTIAL_ENCRYPTION_KEY);
const d = enabled ? describe : describe.skip;

const SECRET = 'e2e-segredo-de-assinatura-com-mais-de-trinta-e-dois-caracteres';
const GROUP = '120363430845284251-group';

d('webhook do monitor de ofertas (e2e, banco e Redis reais)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let endpointId: string;
  let monitorId: string;
  let seq = 0;
  const tag = `e2e${Date.now()}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    // Replica o essencial do bootstrap de src/main.ts (corpo cru, prefixo, validação global).
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();

    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) });
    const crypto = app.get(CredentialCryptoService);
    const user = await prisma.user.create({ data: { name: tag, email: `${tag}@qa.test` } });
    const connection = await prisma.socialConnection.create({
      data: {
        userId: user.id,
        platform: 'TELEGRAM',
        label: 'canal',
        credential: crypto.encrypt('token'),
      },
    });
    const monitor = await prisma.offerMonitor.create({
      data: {
        userId: user.id,
        name: 'e2e',
        status: 'ACTIVE',
        destinationConnectionId: connection.id,
        intervalSeconds: 600,
        windowStartHour: 8,
        windowEndHour: 22,
        keywords: [],
        stores: [],
        sources: { create: [{ kind: 'WHATSAPP_GROUP', groupId: GROUP }] },
      },
    });
    monitorId = monitor.id;
    const endpoint = await prisma.offerMonitorWebhook.create({
      data: { userId: user.id, signingSecret: crypto.encrypt(SECRET) },
    });
    endpointId = endpoint.id;
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
  });

  const post = (
    payload: unknown,
    over: { id?: string; secret?: string; key?: string; sign?: boolean; body?: string } = {},
  ) => {
    const body = over.body ?? JSON.stringify(payload);
    const key = over.key ?? `webhook.delivery.event:0:${tag}-${++seq}`;
    const req = request(app.getHttpServer())
      .post(`/api/v1/monitors/webhooks/omni/${over.id ?? endpointId}`)
      .set('content-type', 'application/json')
      .set('x-idempotency-key', key);
    if (over.sign !== false) {
      req.set('x-webhook-signature', signOmni(over.secret ?? SECRET, key, body, new Date()));
    }
    return req.send(body);
  };
  const offersOf = () =>
    prisma.monitorOffer.findMany({ where: { monitorId }, orderBy: { createdAt: 'asc' } });

  it('mensagem assinada de grupo-fonte com link de loja: 200 e UMA linha na fila, só com URL e hash', async () => {
    const res = await post(groupPayload(GROUP, 'Corre! https://shope.ee/e2e-um só hoje'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'PROCESSED' });
    const rows = await offersOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ url: 'https://shope.ee/e2e-um', status: 'QUEUED' });
    expect(rows[0]?.dedupeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toMatch(/Fulano|5531999990000|Ofertas Secretas|Corre!|@lid/);
  });

  it('a mesma entrega reenviada pelo Omni (mesma chave assinada): 200 DUPLICATE, nada novo', async () => {
    const payload = groupPayload(GROUP, 'olha https://shope.ee/e2e-dois');
    expect((await post(payload, { key: `webhook.delivery.event:0:${tag}-repetida` })).body).toEqual(
      { status: 'PROCESSED' },
    );
    expect((await post(payload, { key: `webhook.delivery.event:0:${tag}-repetida` })).body).toEqual(
      { status: 'DUPLICATE' },
    );
    expect((await offersOf()).filter((o) => o.url.endsWith('e2e-dois'))).toHaveLength(1);
  });

  it('a mesma oferta com rastreadores diferentes não entra de novo (dedupe por URL normalizada)', async () => {
    await post(groupPayload(GROUP, 'https://shope.ee/e2e-tres?utm_source=a'));
    const again = await post(groupPayload(GROUP, 'https://SHOPE.ee/e2e-tres/?fbclid=b'));
    expect(again.status).toBe(200);
    expect((await offersOf()).filter((o) => o.url.includes('e2e-tres'))).toHaveLength(1);
  });

  it('assinatura com segredo errado: 401 e nada gravado', async () => {
    const before = (await offersOf()).length;
    const res = await post(groupPayload(GROUP, 'https://shope.ee/e2e-ruim'), {
      secret: 'outro-segredo-qualquer-xxxxxxxxxxxxxxxxxxxxx',
    });
    expect(res.status).toBe(401);
    expect((await offersOf()).length).toBe(before);
  });

  it('sem cabeçalho de assinatura: 401', async () => {
    expect(
      (await post(groupPayload(GROUP, 'https://shope.ee/e2e-sem'), { sign: false })).status,
    ).toBe(401);
  });

  it('endpoint inexistente responde 401 igual à assinatura ruim (não revela se existe); id que não é uuid: 400', async () => {
    expect(
      (
        await post(groupPayload(GROUP, 'https://shope.ee/x'), {
          id: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(401);
    expect(
      (await post(groupPayload(GROUP, 'https://shope.ee/x'), { id: 'nao-e-uuid' })).status,
    ).toBe(400);
  });

  it('grupo que nenhum monitor usa e conversa individual: 200 IGNORED, nada gravado', async () => {
    const before = (await offersOf()).length;
    expect(
      (await post(groupPayload('999999999999-group', 'https://shope.ee/e2e-outro'))).body,
    ).toEqual({ status: 'IGNORED' });
    const direct = groupPayload(GROUP, 'https://shope.ee/e2e-direto');
    (direct.message.contents[0] as { internal_information: object }).internal_information = {};
    expect((await post(direct)).body).toEqual({ status: 'IGNORED' });
    expect((await offersOf()).length).toBe(before);
  });

  it('mensagem enviada por nós (from_me): ignorada, sem laço', async () => {
    const own = groupPayload(GROUP, 'https://shope.ee/e2e-nosso', {
      metadata: { from_me: true, middleware: 'Z_API_WHATSAPP' },
    });
    expect((await post(own)).body).toEqual({ status: 'IGNORED' });
  });

  it('link que não é de loja (rede social, vídeo) não entra na fila', async () => {
    const before = (await offersOf()).length;
    await post(
      groupPayload(GROUP, 'veja https://youtube.com/watch?v=abc e https://instagram.com/p/1'),
    );
    expect((await offersOf()).length).toBe(before);
  });

  it('o corpo precisa ser exatamente o assinado: um espaço a mais derruba (401)', async () => {
    const payload = groupPayload(GROUP, 'https://shope.ee/e2e-adulterado');
    const body = JSON.stringify(payload);
    const key = `webhook.delivery.event:0:${tag}-${++seq}`;
    const res = await request(app.getHttpServer())
      .post(`/api/v1/monitors/webhooks/omni/${endpointId}`)
      .set('content-type', 'application/json')
      .set('x-idempotency-key', key)
      .set('x-webhook-signature', signOmni(SECRET, key, body, new Date()))
      .send(`${body} `);
    expect(res.status).toBe(401);
  });

  it('as rotas do dono continuam exigindo login (negar por padrão)', async () => {
    for (const path of ['limits', 'webhook', '']) {
      expect((await request(app.getHttpServer()).get(`/api/v1/monitors/${path}`)).status).toBe(401);
    }
    const create = await request(app.getHttpServer()).post('/api/v1/monitors').send({});
    expect(create.status).toBe(401);
  });
});
