import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AbuseLedger, MonitorAudit, MonitorPolicySource } from '../domain/monitor.ports';

/**
 * Bloqueio temporário por abuso dos limites (pedido do dono: "limite para não tomar ban, bloquear"). Cada violação do
 * USUÁRIO soma numa janela; ao atingir o limiar ele fica bloqueado por um tempo. O estado é derivado (validade no
 * Redis, sem coluna no banco) e sai sozinho. O rate limit por IP continua sendo o `ThrottlerGuard` global.
 */
@Injectable()
export class AbuseGuardService {
  constructor(
    private readonly ledger: AbuseLedger,
    private readonly policy: MonitorPolicySource,
    private readonly audit: MonitorAudit,
  ) {}

  async isLockedOut(userId: string): Promise<boolean> {
    return this.ledger.isLocked(userId);
  }

  /** 429 enquanto o usuário estiver bloqueado. */
  async assertNotLockedOut(userId: string): Promise<void> {
    if (await this.ledger.isLocked(userId)) {
      const minutes = this.policy.monitor().lockoutMinutes;
      throw new HttpException(
        `Muitas tentativas acima dos limites. Os monitores ficam bloqueados por até ${minutes} minutos.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Soma uma violação; no limiar, bloqueia e audita (uma vez por bloqueio). */
  async recordViolation(userId: string): Promise<void> {
    const { abuseStrikes, abuseWindowMinutes, lockoutMinutes } = this.policy.monitor();
    const strikes = await this.ledger.addStrike(userId, abuseWindowMinutes * 60);
    if (strikes === abuseStrikes) {
      await this.ledger.lock(userId, lockoutMinutes * 60);
      await this.audit.record('MONITOR_LOCKED_OUT', userId, userId);
    }
  }
}
