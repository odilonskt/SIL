import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import * as QRCode from 'qrcode';
import { generateSecret, generateURI, verify } from 'otplib';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const BACKUP_CODE_COUNT = 10;
const ISSUER = 'SIL';
// O `verify` do otplib v13 LANÇA (não devolve `valid: false`) para tudo que não sejam 6 dígitos ASCII, inclusive
// com um espaço sobrando. Um código de backup (10 hex) ou um erro de digitação virava 500 antes de chegar à
// conferência do código de backup.
const TOTP_TOKEN_FORMAT = /^\d{6}$/;

@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialCrypto: CredentialCryptoService,
  ) {}

  /**
   * Gera um novo segredo TOTP e guarda criptografado — 2FA só fica
   * realmente ativo depois de confirmar um código em enable().
   */
  async setup(
    userId: string,
    userEmail: string,
  ): Promise<{ otpauthUrl: string; qrCodeDataUrl: string }> {
    const secret = generateSecret();

    // Com o 2FA ligado, só o `disable` (que pede a senha) troca o segredo: uma sessão roubada não o desliga por
    // aqui. A condição vai no `where` para não correr com um `enable` simultâneo.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, twoFactorEnabled: false },
      data: { twoFactorSecret: this.credentialCrypto.encrypt(secret) },
    });
    if (count === 0) {
      throw new BadRequestException('Desative o 2FA antes de configurar de novo');
    }

    const otpauthUrl = generateURI({ issuer: ISSUER, label: userEmail, secret });
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

    return { otpauthUrl, qrCodeDataUrl };
  }

  /** Confirma o código do app autenticador e ativa o 2FA de verdade. */
  async enable(userId: string, code: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { twoFactorSecret: true },
    });

    if (!user?.twoFactorSecret) {
      throw new BadRequestException('Gere um código QR primeiro (POST /auth/2fa/setup)');
    }

    const secret = this.credentialCrypto.decrypt(user.twoFactorSecret);
    if (!(await this.isValidTotp(secret, code))) {
      throw new BadRequestException('Código inválido');
    }

    const backupCodes = Array.from({ length: BACKUP_CODE_COUNT }, () =>
      randomBytes(5).toString('hex'),
    );

    await this.prisma.$transaction(async (tx) => {
      // O segredo conferido vai no `where`: um `setup` entre a conferência e a escrita ativaria outro segredo.
      const { count } = await tx.user.updateMany({
        where: { id: userId, twoFactorEnabled: false, twoFactorSecret: user.twoFactorSecret },
        data: { twoFactorEnabled: true },
      });
      if (count === 0) {
        throw new BadRequestException('A configuração do 2FA mudou. Gere um novo código QR');
      }
      await tx.twoFactorBackupCode.deleteMany({ where: { userId } });
      await tx.twoFactorBackupCode.createMany({
        data: backupCodes.map((code) => ({ userId, codeHash: this.hashBackupCode(code) })),
      });
    });

    return backupCodes;
  }

  async disable(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { twoFactorEnabled: false, twoFactorSecret: null },
      }),
      this.prisma.twoFactorBackupCode.deleteMany({ where: { userId } }),
    ]);
  }

  /** Aceita tanto o código do app autenticador quanto um código de backup. */
  async verifyCode(userId: string, code: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { twoFactorSecret: true },
    });
    if (!user?.twoFactorSecret) {
      return false;
    }

    const secret = this.credentialCrypto.decrypt(user.twoFactorSecret);
    if (await this.isValidTotp(secret, code)) {
      return true;
    }

    const backupCode = await this.prisma.twoFactorBackupCode.findUnique({
      where: { codeHash: this.hashBackupCode(code) },
      select: { id: true, userId: true, usedAt: true },
    });
    if (!backupCode || backupCode.userId !== userId || backupCode.usedAt) {
      return false;
    }

    // Consumo atômico: duas requisições paralelas com o mesmo código disputam o `usedAt: null`; só uma leva count 1.
    const { count } = await this.prisma.twoFactorBackupCode.updateMany({
      where: { id: backupCode.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    return count === 1;
  }

  /** TOTP do app autenticador; qualquer coisa fora do formato (ex.: código de backup) é só "não é TOTP". */
  private async isValidTotp(secret: string, code: string): Promise<boolean> {
    const token = code.trim();
    if (!TOTP_TOKEN_FORMAT.test(token)) {
      return false;
    }
    const result = await verify({ secret, token });
    return result.valid;
  }

  private hashBackupCode(code: string): string {
    return createHash('sha256').update(code.trim().toLowerCase()).digest('hex');
  }
}
