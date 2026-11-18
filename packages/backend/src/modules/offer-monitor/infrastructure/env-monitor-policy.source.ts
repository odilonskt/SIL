import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ZapiPolicyProvider } from '../../zapi/infrastructure/zapi-policy.provider';
import { MonitorPolicySource } from '../domain/monitor.ports';
import {
  DEFAULT_MONITOR_POLICY,
  DEFAULT_SCAN_POLICY,
  MonitorPolicy,
  ScanPolicy,
  SendCadencePolicy,
} from '../domain/monitor-policy';

/** Monta a política das variáveis `MONITOR_*` e `SCAN_*` (env.schema.ts); o que faltar cai no padrão do domínio. */
@Injectable()
export class EnvMonitorPolicySource extends MonitorPolicySource {
  constructor(
    private readonly config: ConfigService,
    private readonly zapiPolicy: ZapiPolicyProvider,
  ) {
    super();
  }

  private read(name: string, fallback: number): number {
    return this.config.get<number>(name) ?? fallback;
  }

  monitor(): MonitorPolicy {
    const d = DEFAULT_MONITOR_POLICY;
    return {
      minIntervalSeconds: this.read('MONITOR_MIN_INTERVAL_SECONDS', d.minIntervalSeconds),
      queueMax: this.read('MONITOR_QUEUE_MAX', d.queueMax),
      offerTtlMinutes: this.read('MONITOR_OFFER_TTL_MINUTES', d.offerTtlMinutes),
      dedupeHours: this.read('MONITOR_DEDUPE_HOURS', d.dedupeHours),
      breakerThreshold: this.read('MONITOR_BREAKER_THRESHOLD', d.breakerThreshold),
      abuseStrikes: this.read('MONITOR_ABUSE_STRIKES', d.abuseStrikes),
      abuseWindowMinutes: this.read('MONITOR_ABUSE_WINDOW_MINUTES', d.abuseWindowMinutes),
      lockoutMinutes: this.read('MONITOR_LOCKOUT_MINUTES', d.lockoutMinutes),
      ingestPerMinute: this.read('MONITOR_INGEST_PER_MINUTE', d.ingestPerMinute),
      maxSourceGroups: this.read('MONITOR_MAX_SOURCE_GROUPS', d.maxSourceGroups),
      maxScanUrls: this.read('MONITOR_MAX_SCAN_URLS', d.maxScanUrls),
      webhookToleranceSeconds: this.read(
        'MONITOR_WEBHOOK_TOLERANCE_SECONDS',
        d.webhookToleranceSeconds,
      ),
      offerRetentionDays: this.read('MONITOR_OFFER_RETENTION_DAYS', d.offerRetentionDays),
    };
  }

  scan(): ScanPolicy {
    const d = DEFAULT_SCAN_POLICY;
    return {
      minIntervalMinutes: this.read('SCAN_MIN_INTERVAL_MINUTES', d.minIntervalMinutes),
      hostGapSeconds: this.read('SCAN_HOST_MIN_GAP_SECONDS', d.hostGapSeconds),
      maxBytes: this.read('SCAN_MAX_BYTES', d.maxBytes),
      maxLinksPerPage: this.read('SCAN_MAX_LINKS_PER_PAGE', d.maxLinksPerPage),
    };
  }

  /** A política de envio da Z-API tem os campos da cadência (e mais alguns): é compatível por estrutura. */
  send(): SendCadencePolicy {
    return this.zapiPolicy.get();
  }
}
