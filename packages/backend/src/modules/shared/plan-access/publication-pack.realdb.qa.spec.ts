// QA com banco REAL (migrations aplicadas). Só roda com QA_REAL_DB_URL apontando para um Postgres descartável:
//   QA_REAL_DB_URL=postgresql://postgres@127.0.0.1:54329/postgres yarn test publication-pack.realdb
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../../generated/prisma/client';
import {
  consumePublicationPack,
  getPublicationPackBalance,
  grantPublicationPack,
  restorePublicationPack,
  revokePublicationPack,
} from './publication-pack';

const url = process.env.QA_REAL_DB_URL;
const d = url ? describe : describe.skip;

d('publication-pack (banco real)', () => {
  let prisma: PrismaClient;
  const tag = `qa${Date.now()}`;
  let seq = 0;

  const mkUser = () =>
    prisma.user.create({ data: { name: `${tag}-${seq}`, email: `${tag}-${seq++}@qa.test` } });
  const rowOf = (paymentId: string) =>
    prisma.publicationPackCredit.findUniqueOrThrow({ where: { paymentId } });

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('crédito é idempotente por paymentId: a 2ª entrega do mesmo pagamento não credita', async () => {
    const user = await mkUser();
    const paymentId = `${tag}-pay-idem`;

    const first = await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 250,
      paymentId,
      validity: 'months12',
    });
    const second = await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 250,
      paymentId,
      validity: 'months12',
    });

    expect(first).toEqual({ granted: true });
    expect(second).toEqual({ granted: false });
    expect(await getPublicationPackBalance(prisma, user.id)).toBe(250);
    expect(await prisma.publicationPackCredit.count({ where: { userId: user.id } })).toBe(1);
  });

  it('consumo concorrente: 40 publicações disputando 20 unidades gastam exatamente 20, sem saldo negativo', async () => {
    const user = await mkUser();
    const paymentId = `${tag}-pay-race`;
    await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 20,
      paymentId,
      validity: 'months12',
    });

    const results = await Promise.all(
      Array.from({ length: 40 }, () => consumePublicationPack(prisma, user.id)),
    );

    expect(results.filter(Boolean)).toHaveLength(20);
    expect((await rowOf(paymentId)).remaining).toBe(0);
    expect(await getPublicationPackBalance(prisma, user.id)).toBe(0);
  });

  it('pacote vencido não é consumido nem entra no saldo', async () => {
    const user = await mkUser();
    await prisma.publicationPackCredit.create({
      data: {
        userId: user.id,
        quantity: 50,
        remaining: 50,
        expiresAt: new Date(Date.now() - 60_000),
        paymentId: `${tag}-pay-expired`,
      },
    });

    expect(await consumePublicationPack(prisma, user.id)).toBe(false);
    expect(await getPublicationPackBalance(prisma, user.id)).toBe(0);
  });

  it('gasta primeiro o pacote que vence antes', async () => {
    const user = await mkUser();
    const soon = new Date(Date.now() + 5 * 24 * 3600_000);
    const later = new Date(Date.now() + 300 * 24 * 3600_000);
    await prisma.publicationPackCredit.createMany({
      data: [
        { userId: user.id, quantity: 5, remaining: 5, expiresAt: later, paymentId: `${tag}-late` },
        { userId: user.id, quantity: 5, remaining: 5, expiresAt: soon, paymentId: `${tag}-soon` },
      ],
    });

    await consumePublicationPack(prisma, user.id);

    expect((await rowOf(`${tag}-soon`)).remaining).toBe(4);
    expect((await rowOf(`${tag}-late`)).remaining).toBe(5);
  });

  it('estorno guarda o saldo restante; disputa ganha devolve só ele, uma vez', async () => {
    const user = await mkUser();
    const paymentId = `${tag}-pay-dispute`;
    await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 250,
      paymentId,
      validity: 'months12',
    });
    for (let i = 0; i < 70; i += 1) {
      await consumePublicationPack(prisma, user.id);
    }

    expect(await revokePublicationPack(prisma, paymentId)).toEqual({ revoked: true });
    expect(await rowOf(paymentId)).toMatchObject({ remaining: 0, revokedQuantity: 180 });
    expect(await getPublicationPackBalance(prisma, user.id)).toBe(0);
    // Revogar de novo (reentrega do estorno) não guarda nada a mais.
    expect(await revokePublicationPack(prisma, paymentId)).toEqual({ revoked: false });
    expect((await rowOf(paymentId)).revokedQuantity).toBe(180);

    expect(await restorePublicationPack(prisma, paymentId)).toEqual({ restored: 180 });
    expect(await rowOf(paymentId)).toMatchObject({ remaining: 180, revokedQuantity: 0 });
    expect(await restorePublicationPack(prisma, paymentId)).toEqual({ restored: 0 });
    expect(await getPublicationPackBalance(prisma, user.id)).toBe(180);
  });

  it('revogação concorrente com consumo: o que foi guardado é exatamente o que sobrou', async () => {
    const user = await mkUser();
    const paymentId = `${tag}-pay-revrace`;
    await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 100,
      paymentId,
      validity: 'months12',
    });

    const consumes = Array.from({ length: 30 }, () => consumePublicationPack(prisma, user.id));
    const revoke = revokePublicationPack(prisma, paymentId);
    const done = (await Promise.all(consumes)).filter(Boolean).length;
    await revoke;

    const row = await rowOf(paymentId);
    // Nenhuma unidade some nem se duplica: gasto + guardado = pacote inteiro.
    expect(done + row.revokedQuantity + row.remaining).toBe(100);
    expect(row.remaining).toBe(0);
  });

  it('P2002 capturado dentro de transação ABORTA a transação (25P02): o crédito tem de ser a última operação', async () => {
    const user = await mkUser();
    const paymentId = `${tag}-pay-tx`;
    await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 10,
      paymentId,
      validity: 'months12',
    });

    // Comportamento real do Postgres, medido aqui: credita de novo (o P2002 é capturado e vira `granted: false`) e
    // o comando SEGUINTE na mesma transação falha. Por isso `confirmStripePack` chama `grantPublicationPack` por
    // último e só depois do claim por `updateMany` (que garante que o crédito de um pagamento nunca já existe).
    // Se alguém reordenar, este teste avisa.
    const error = await prisma
      .$transaction(async (tx) => {
        const again = await grantPublicationPack(tx as never, {
          userId: user.id,
          quantity: 10,
          paymentId,
          validity: 'months12',
        });
        expect(again).toEqual({ granted: false });
        await getPublicationPackBalance(tx as never, user.id);
      })
      .then(
        () => null,
        (e: unknown) => String(e),
      );

    expect(error).toMatch(/25P02|current transaction is aborted/);
    // Nada foi creditado a mais por causa disso.
    expect(await getPublicationPackBalance(prisma, user.id)).toBe(10);
  });

  it('apagar o usuário apaga o saldo (cascade), sem sobrar linha órfã', async () => {
    const user = await mkUser();
    await grantPublicationPack(prisma, {
      userId: user.id,
      quantity: 10,
      paymentId: `${tag}-pay-cascade`,
      validity: 'months12',
    });

    await prisma.user.delete({ where: { id: user.id } });

    expect(await prisma.publicationPackCredit.count({ where: { userId: user.id } })).toBe(0);
  });
});
