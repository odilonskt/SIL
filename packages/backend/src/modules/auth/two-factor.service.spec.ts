import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import { generate, generateSecret } from 'otplib';
import { TwoFactorService } from './two-factor.service';

// O TOTP muda a cada 30 s e o service lê o relógio por Date.now(): relógio fixo para o teste não depender
// de quando roda. Os tokens são gerados pelo otplib de verdade (nada de mockar a verificação).
const NOW_MS = Date.UTC(2026, 0, 15, 12, 0, 10);
const NOW_S = Math.floor(NOW_MS / 1000);
const SECRET = generateSecret();

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const wrongToken = (valid: string) => (valid === '000000' ? '111111' : '000000');

function build() {
  const prisma = {
    user: {
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn(),
    },
    twoFactorBackupCode: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn(),
  };
  // Aceita as duas formas: lista (disable) e interativa (enable), com o próprio mock como `tx`.
  prisma.$transaction.mockImplementation((arg: unknown) =>
    typeof arg === 'function' ? arg(prisma) : Promise.resolve([]),
  );
  // Cifra reversível e visível: o teste distingue "segredo cifrado" de "segredo em texto puro".
  const crypto = {
    encrypt: jest.fn((plain: string) => `enc:${plain}`),
    decrypt: jest.fn((stored: string) => stored.replace(/^enc:/, '')),
  };
  const service = new TwoFactorService(prisma as never, crypto as never);
  return { prisma, crypto, service };
}

describe('TwoFactorService', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('setup', () => {
    it('com o 2FA ligado é recusado e não devolve QR (sessão roubada não troca o segredo)', async () => {
      const { prisma, service } = build();
      // O `where` exige `twoFactorEnabled: false`: com o 2FA ligado nenhuma linha casa.
      prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.setup('u1', 'a@b.com')).rejects.toThrow(BadRequestException);
      expect(prisma.user.updateMany.mock.calls[0][0].where.twoFactorEnabled).toBe(false);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('usa SIL como emissor no otpauth URL', async () => {
      const { service } = build();

      const { otpauthUrl } = await service.setup('u1', 'a@b.com');

      expect(otpauthUrl).toContain('issuer=SIL');
      expect(otpauthUrl).not.toMatch(/feedback/i);
    });

    it('guarda o segredo só cifrado e mantém o 2FA desligado até confirmar um código', async () => {
      const { prisma, crypto, service } = build();

      const { otpauthUrl, qrCodeDataUrl } = await service.setup('u1', 'a@b.com');

      const secret = new URL(otpauthUrl).searchParams.get('secret') as string;
      expect(secret).toBeTruthy();
      expect(crypto.encrypt).toHaveBeenCalledWith(secret);
      const update = prisma.user.updateMany.mock.calls[0][0];
      expect(update.where).toEqual({ id: 'u1', twoFactorEnabled: false });
      expect(update.data).toEqual({ twoFactorSecret: `enc:${secret}` });
      expect(update.data.twoFactorSecret).not.toBe(secret);
      expect(qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    });
  });

  describe('enable', () => {
    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(NOW_MS));

    it.each([
      ['usuário sem registro', null],
      ['usuário sem segredo gerado', { twoFactorSecret: null }],
    ])('%s: pede o setup primeiro e não grava nada', async (_name, user) => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service.enable('u1', '123456')).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('lê o segredo só do usuário informado', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });

      await service
        .enable('u1', await generate({ secret: SECRET, epoch: NOW_S }))
        .catch(() => undefined);

      expect(prisma.user.findUnique.mock.calls[0][0].where).toEqual({ id: 'u1' });
    });

    it('código errado: 400, não ativa e não cria códigos de backup', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });
      const valid = await generate({ secret: SECRET, epoch: NOW_S });

      await expect(service.enable('u1', wrongToken(valid))).rejects.toThrow('Código inválido');

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.twoFactorBackupCode.createMany).not.toHaveBeenCalled();
    });

    it.each(['12345', '1234567', 'abcdef', '', 'abcdef0123'])(
      'código fora do formato (%j): 400 "Código inválido", nunca 500 (o otplib lança para token malformado)',
      async (malformed) => {
        const { prisma, service } = build();
        prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });

        await expect(service.enable('u1', malformed)).rejects.toThrow(BadRequestException);

        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it('aceita o código com espaços nas pontas (colado do app autenticador)', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });
      const valid = await generate({ secret: SECRET, epoch: NOW_S });

      await expect(service.enable('u1', ` ${valid} `)).resolves.toHaveLength(10);
    });

    it('código da janela anterior (30 s antes) também é recusado: sem tolerância de relógio', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });
      const stale = await generate({ secret: SECRET, epoch: NOW_S - 30 });

      await expect(service.enable('u1', stale)).rejects.toThrow('Código inválido');
    });

    it('código certo: ativa, troca os códigos de backup e devolve só o texto puro uma vez', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });

      const backupCodes = await service.enable(
        'u1',
        await generate({ secret: SECRET, epoch: NOW_S }),
      );

      expect(backupCodes).toHaveLength(10);
      expect(new Set(backupCodes).size).toBe(10);
      backupCodes.forEach((code) => expect(code).toMatch(/^[0-9a-f]{10}$/));

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'u1', twoFactorEnabled: false, twoFactorSecret: `enc:${SECRET}` },
        data: { twoFactorEnabled: true },
      });
      expect(prisma.twoFactorBackupCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
      const { data } = prisma.twoFactorBackupCode.createMany.mock.calls[0][0] as {
        data: { userId: string; codeHash: string }[];
      };
      expect(data).toHaveLength(10);
      // Só o hash vai ao banco: o texto puro dos códigos nunca é gravado.
      expect(data.map((row) => row.codeHash).sort()).toEqual(backupCodes.map(sha256).sort());
      data.forEach((row) => expect(row.userId).toBe('u1'));
      expect(JSON.stringify(data)).not.toContain(backupCodes[0]);
      // Atomicidade: ativar, apagar os antigos e criar os novos numa transação só.
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('segredo trocado (ou 2FA já ligado) entre a conferência e a escrita: 400 sem gravar códigos', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });
      prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.enable('u1', await generate({ secret: SECRET, epoch: NOW_S })),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.twoFactorBackupCode.deleteMany).not.toHaveBeenCalled();
      expect(prisma.twoFactorBackupCode.createMany).not.toHaveBeenCalled();
    });
  });

  describe('disable', () => {
    it('desliga, apaga o segredo e os códigos de backup do próprio usuário, numa transação', async () => {
      const { prisma, service } = build();

      await service.disable('u1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { twoFactorEnabled: false, twoFactorSecret: null },
      });
      expect(prisma.twoFactorBackupCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction.mock.calls[0][0]).toHaveLength(2);
    });
  });

  describe('verifyCode', () => {
    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(NOW_MS));

    function withSecret() {
      const ctx = build();
      ctx.prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: `enc:${SECRET}` });
      return ctx;
    }

    it('sem segredo configurado: false, sem sequer olhar os códigos de backup', async () => {
      const { prisma, service } = build();
      prisma.user.findUnique.mockResolvedValue({ twoFactorSecret: null });

      await expect(service.verifyCode('u1', 'abcdef0123')).resolves.toBe(false);

      expect(prisma.twoFactorBackupCode.findUnique).not.toHaveBeenCalled();
    });

    it('TOTP válido: true, sem consumir código de backup', async () => {
      const { prisma, service } = withSecret();

      await expect(
        service.verifyCode('u1', await generate({ secret: SECRET, epoch: NOW_S })),
      ).resolves.toBe(true);

      expect(prisma.twoFactorBackupCode.findUnique).not.toHaveBeenCalled();
      expect(prisma.twoFactorBackupCode.updateMany).not.toHaveBeenCalled();
    });

    it('TOTP com espaços nas pontas é aceito', async () => {
      const { prisma, service } = withSecret();
      const valid = await generate({ secret: SECRET, epoch: NOW_S });

      await expect(service.verifyCode('u1', `${valid} `)).resolves.toBe(true);

      expect(prisma.twoFactorBackupCode.findUnique).not.toHaveBeenCalled();
    });

    it.each(['12345', '1234567', 'abcdef', ''])(
      'entrada fora do formato do TOTP (%j) não lança: segue para o código de backup e dá false',
      async (malformed) => {
        const { prisma, service } = withSecret();
        prisma.twoFactorBackupCode.findUnique.mockResolvedValue(null);

        await expect(service.verifyCode('u1', malformed)).resolves.toBe(false);

        expect(prisma.twoFactorBackupCode.findUnique).toHaveBeenCalledTimes(1);
      },
    );

    it('TOTP inválido e nenhum código de backup igual: false', async () => {
      const { prisma, service } = withSecret();
      prisma.twoFactorBackupCode.findUnique.mockResolvedValue(null);
      const valid = await generate({ secret: SECRET, epoch: NOW_S });

      await expect(service.verifyCode('u1', wrongToken(valid))).resolves.toBe(false);

      expect(prisma.twoFactorBackupCode.updateMany).not.toHaveBeenCalled();
    });

    it('código de backup válido do próprio usuário: true e fica marcado como usado', async () => {
      const { prisma, service } = withSecret();
      prisma.twoFactorBackupCode.findUnique.mockResolvedValue({
        id: 'bc1',
        userId: 'u1',
        usedAt: null,
      });

      await expect(service.verifyCode('u1', 'abcdef0123')).resolves.toBe(true);

      expect(prisma.twoFactorBackupCode.findUnique.mock.calls[0][0].where).toEqual({
        codeHash: sha256('abcdef0123'),
      });
      const update = prisma.twoFactorBackupCode.updateMany.mock.calls[0][0];
      expect(update.where).toEqual({ id: 'bc1', usedAt: null });
      expect(update.data.usedAt).toBeInstanceOf(Date);
    });

    it('mesmo código de backup em duas requisições paralelas: só uma vale', async () => {
      const { prisma, service } = withSecret();
      // Ambas leem o código ainda livre; o banco deixa só a primeira gravação casar `usedAt: null`.
      prisma.twoFactorBackupCode.findUnique.mockResolvedValue({
        id: 'bc1',
        userId: 'u1',
        usedAt: null,
      });
      let used = false;
      prisma.twoFactorBackupCode.updateMany.mockImplementation(async () => {
        const count = used ? 0 : 1;
        used = true;
        return { count };
      });

      const results = await Promise.all([
        service.verifyCode('u1', 'abcdef0123'),
        service.verifyCode('u1', 'abcdef0123'),
      ]);

      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('código de backup já usado: false (uso único) e não é regravado', async () => {
      const { prisma, service } = withSecret();
      prisma.twoFactorBackupCode.findUnique.mockResolvedValue({
        id: 'bc1',
        userId: 'u1',
        usedAt: new Date('2026-01-01T00:00:00Z'),
      });

      await expect(service.verifyCode('u1', 'abcdef0123')).resolves.toBe(false);

      expect(prisma.twoFactorBackupCode.updateMany).not.toHaveBeenCalled();
    });

    it('código de backup de OUTRO usuário: false e não é consumido', async () => {
      const { prisma, service } = withSecret();
      prisma.twoFactorBackupCode.findUnique.mockResolvedValue({
        id: 'bc9',
        userId: 'outro-usuario',
        usedAt: null,
      });

      await expect(service.verifyCode('u1', 'abcdef0123')).resolves.toBe(false);

      expect(prisma.twoFactorBackupCode.updateMany).not.toHaveBeenCalled();
    });

    it('normaliza o código de backup (espaços e maiúsculas) antes de comparar o hash', async () => {
      const { prisma, service } = withSecret();
      prisma.twoFactorBackupCode.findUnique.mockResolvedValue(null);

      await service.verifyCode('u1', '  ABCDEF0123 ');

      expect(prisma.twoFactorBackupCode.findUnique.mock.calls[0][0].where).toEqual({
        codeHash: sha256('abcdef0123'),
      });
    });
  });
});
