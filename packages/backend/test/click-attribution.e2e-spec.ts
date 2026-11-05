/**
 * QA da issue #106 (atribuição de cliques por post/campanha/canal): prova com Postgres e
 * Redis reais contra o backend real rodando (`yarn dev`), batendo em GET /api/v1/r/:id via HTTP.
 *
 *   QA_E2E_API=http://127.0.0.1:3091 \
 *   QA_E2E_DATABASE_URL=postgresql://admin:secret@127.0.0.1:5433/monorepo_db \
 *   yarn jest --config ./test/jest-e2e.json --testPathPattern=click-attribution
 *
 * Pula sozinho se as variáveis QA_E2E_* não existirem.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { PrismaClient } from '../generated/prisma/client';

const API = process.env.QA_E2E_API;
const DB = process.env.QA_E2E_DATABASE_URL;
const maybe = API && DB ? describe : describe.skip;

maybe('GET /api/v1/r/:id — atribuição de clique (issue #106)', () => {
  jest.setTimeout(60_000);

  let prisma: PrismaClient;
  const userIds: string[] = [];

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB }) });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  const mkUser = async (tag: string) => {
    const u = await prisma.user.create({
      data: { name: `qa-${tag}`, email: `qa-click-${tag}-${Date.now()}@example.test` },
    });
    userIds.push(u.id);
    return u;
  };

  const mkLink = (userId: string, url: string) =>
    prisma.affiliateLink.create({
      data: { marketplace: 'AMAZON', input: url, generatedUrl: url, userId },
    });

  const mkConn = (userId: string) =>
    prisma.socialConnection.create({
      data: { userId, platform: 'TELEGRAM', label: 'qa', credential: 'x' },
    });

  const mkPost = (userId: string, affiliateLinkId: string) =>
    prisma.salesPost.create({ data: { userId, affiliateLinkId, message: 'oferta' } });

  const mkTarget = (salesPostId: string, connectionId: string) =>
    prisma.salesPostTarget.create({ data: { salesPostId, connectionId } });

  it('t válido grava salesPostTargetId/platform e redireciona 302', async () => {
    const user = await mkUser('owner1');
    const link = await mkLink(user.id, 'https://marketplace.example/valid-t');
    const conn = await mkConn(user.id);
    const post = await mkPost(user.id, link.id);
    const target = await mkTarget(post.id, conn.id);

    const res = await request(API!)
      .get(`/api/v1/r/${link.id}`)
      .query({ t: target.id })
      .set('User-Agent', 'Mozilla/5.0 qa-real-browser')
      .set('X-Forwarded-For', '203.0.113.10');

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(link.generatedUrl);

    const click = await prisma.affiliateLinkClick.findFirstOrThrow({
      where: { affiliateLinkId: link.id },
    });
    expect(click.salesPostTargetId).toBe(target.id);
    expect(click.platform).toBe('TELEGRAM');
    expect(click.isBot).toBe(false);
  });

  it('t pertencente a um link de OUTRO usuário é ignorado: clique sem origem, 302 normal, sem leak de dados do outro usuário na resposta', async () => {
    const owner = await mkUser('owner2');
    const stranger = await mkUser('stranger2');

    const ownerLink = await mkLink(owner.id, 'https://marketplace.example/owner-link');
    const strangerLink = await mkLink(
      stranger.id,
      'https://marketplace.example/stranger-secret-link',
    );
    const strangerConn = await mkConn(stranger.id);
    const strangerPost = await mkPost(stranger.id, strangerLink.id);
    const foreignTarget = await mkTarget(strangerPost.id, strangerConn.id);

    const res = await request(API!)
      .get(`/api/v1/r/${ownerLink.id}`)
      .query({ t: foreignTarget.id })
      .set('User-Agent', 'Mozilla/5.0 qa-real-browser')
      .set('X-Forwarded-For', '203.0.113.11');

    expect(res.status).toBe(302);
    // Redireciona pro link do dono (nunca pro do estranho) e não vaza nada do outro usuário.
    expect(res.headers.location).toBe(ownerLink.generatedUrl);
    expect(JSON.stringify(res.headers)).not.toContain('stranger-secret-link');
    expect(res.text ?? '').not.toContain('stranger-secret-link');

    const click = await prisma.affiliateLinkClick.findFirstOrThrow({
      where: { affiliateLinkId: ownerLink.id },
    });
    expect(click.salesPostTargetId).toBeNull();
    expect(click.platform).toBeNull();
  });

  it('user-agent de robô conhecido grava isBot=true e ainda redireciona 302', async () => {
    const user = await mkUser('bot1');
    const link = await mkLink(user.id, 'https://marketplace.example/bot-ua');

    const res = await request(API!)
      .get(`/api/v1/r/${link.id}`)
      .set('User-Agent', 'facebookexternalhit/1.1')
      .set('X-Forwarded-For', '203.0.113.12');

    expect(res.status).toBe(302);
    const click = await prisma.affiliateLinkClick.findFirstOrThrow({
      where: { affiliateLinkId: link.id },
    });
    expect(click.isBot).toBe(true);
  });

  it('cliques repetidos do mesmo IP no mesmo link dentro da janela de dedupe contam uma vez', async () => {
    const user = await mkUser('dedupe1');
    const link = await mkLink(user.id, 'https://marketplace.example/dedupe');

    for (let i = 0; i < 3; i++) {
      const res = await request(API!)
        .get(`/api/v1/r/${link.id}`)
        .set('User-Agent', 'Mozilla/5.0 qa-real-browser')
        .set('X-Forwarded-For', '203.0.113.13');
      expect(res.status).toBe(302);
    }

    const count = await prisma.affiliateLinkClick.count({ where: { affiliateLinkId: link.id } });
    expect(count).toBe(1);
  });

  it('t sintaticamente malformado (SQL-injection-shaped, string gigante, não-UUID) nunca derruba o redirect nem vaza stack trace', async () => {
    const user = await mkUser('malformed1');

    const payloads = [
      "' OR '1'='1'; DROP TABLE \"AffiliateLinkClick\"; --",
      'a'.repeat(5000),
      'not-a-uuid-at-all',
    ];

    // Um link por payload: a dedupe é por (link, ip) e todas as chamadas deste teste saem
    // do mesmo IP real (loopback), então reusar o mesmo link colapsaria os 3 cliques em 1.
    for (const [i, t] of payloads.entries()) {
      const link = await mkLink(user.id, `https://marketplace.example/malformed-${i}`);

      const res = await request(API!)
        .get(`/api/v1/r/${link.id}`)
        .query({ t })
        .set('User-Agent', `Mozilla/5.0 qa-real-browser-${i}`);

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(link.generatedUrl);
      expect(res.text ?? '').not.toMatch(/at\s+.*\((.*\/src\/|.*\.ts:)/);

      const click = await prisma.affiliateLinkClick.findFirstOrThrow({
        where: { affiliateLinkId: link.id },
      });
      expect(click.salesPostTargetId).toBeNull();
    }
  });

  it('dois targets (canais) do mesmo SalesPost têm ids distintos (base da URL `?t=` distinta por canal)', async () => {
    const user = await mkUser('multichannel1');
    const link = await mkLink(user.id, 'https://marketplace.example/multi-channel');
    const connA = await mkConn(user.id);
    const connB = await mkConn(user.id);
    const post = await mkPost(user.id, link.id);
    const targetA = await mkTarget(post.id, connA.id);
    const targetB = await mkTarget(post.id, connB.id);

    expect(targetA.id).not.toBe(targetB.id);

    // Clientes de teste batem via loopback (mesmo IP real sempre, X-Forwarded-For não é
    // confiável sem 'trust proxy'); a dedupe é por (link, ip), então os 2 cliques precisam
    // ficar fora da mesma janela pra não colapsar em 1 — por isso o teste roda com
    // CLICK_DEDUP_SECONDS=1 e aguarda a janela passar entre as duas chamadas.
    const resA = await request(API!)
      .get(`/api/v1/r/${link.id}`)
      .query({ t: targetA.id })
      .set('User-Agent', 'Mozilla/5.0 qa-real-browser');
    await new Promise((r) => setTimeout(r, 1500));
    const resB = await request(API!)
      .get(`/api/v1/r/${link.id}`)
      .query({ t: targetB.id })
      .set('User-Agent', 'Mozilla/5.0 qa-real-browser');

    expect(resA.status).toBe(302);
    expect(resB.status).toBe(302);

    const clicks = await prisma.affiliateLinkClick.findMany({
      where: { affiliateLinkId: link.id },
      select: { salesPostTargetId: true },
    });
    expect(clicks.map((c) => c.salesPostTargetId).sort()).toEqual([targetA.id, targetB.id].sort());
  });
});
