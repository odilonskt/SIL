import { ForbiddenException, Injectable } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { ZapiConsentRepository } from '../domain/zapi.ports';
import { ZapiPolicyProvider } from '../infrastructure/zapi-policy.provider';

/** Quem pode usar o WhatsApp em grupos: termo de risco aceito, plataforma liberada no plano e teto diário maior que zero. */
@Injectable()
export class ZapiAccessService {
  constructor(
    private readonly consents: ZapiConsentRepository,
    private readonly planAccess: PlanAccessService,
    private readonly policy: ZapiPolicyProvider,
  ) {}

  async getConsent(userId: string) {
    const [consent, currentTermsVersion] = await Promise.all([
      this.consents.find(userId),
      this.consents.currentTermsVersion(),
    ]);
    return {
      accepted: consent !== null,
      acceptedAt: consent?.acceptedAt ?? null,
      acceptedTermsVersion: consent?.termsVersion ?? null,
      currentTermsVersion,
    };
  }

  async acceptConsent(userId: string) {
    await this.consents.accept(userId);
    return this.getConsent(userId);
  }

  async hasAcceptedRisks(userId: string): Promise<boolean> {
    return (await this.consents.find(userId)) !== null;
  }

  /** 403 se faltar qualquer um dos três requisitos. */
  async assertCanUse(userId: string): Promise<void> {
    if (!(await this.hasAcceptedRisks(userId))) {
      throw new ForbiddenException('Aceite o termo de risco do WhatsApp antes de conectar grupos');
    }
    await this.planAccess.assertCanUsePlatform(userId, 'WHATSAPP_ZAPI');
    if ((await this.planAccess.getZapiDailyLimit(userId)) <= 0) {
      throw new ForbiddenException(
        'Seu plano não inclui o envio para grupos de WhatsApp por QR Code',
      );
    }
  }

  /** Limites aplicados ao usuário, para a tela explicar por que um envio foi segurado. */
  async getLimits(userId: string) {
    const policy = this.policy.get();
    return {
      dailyLimitByPlan: await this.planAccess.getZapiDailyLimit(userId),
      hourlyLimitPerChannel: policy.hourlyCapPerChannel,
      minGapSeconds: policy.minGapSeconds,
      gapJitterSeconds: policy.gapJitterSeconds,
      quietHours: {
        startHour: policy.quietStartHour,
        endHour: policy.quietEndHour,
        timeZone: 'America/Sao_Paulo',
      },
      warmup: { days: policy.warmupDays, dailyLimit: policy.warmupDailyLimit },
      contentRules: {
        duplicateWindowHours: policy.duplicateWindowHours,
        spreadMaxGroups: policy.spreadMaxGroups,
        spreadWindowMinutes: policy.spreadWindowMinutes,
      },
    };
  }
}
