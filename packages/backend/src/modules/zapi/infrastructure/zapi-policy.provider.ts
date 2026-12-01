import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_SEND_POLICY, ZapiSendPolicy } from '../domain/send-policy';

/** Monta a política a partir das variáveis `ZAPI_*` (env.schema.ts); o que faltar cai no padrão do domínio. */
@Injectable()
export class ZapiPolicyProvider {
  constructor(private readonly config: ConfigService) {}

  get(): ZapiSendPolicy {
    const read = (name: string, fallback: number) => this.config.get<number>(name) ?? fallback;
    const d = DEFAULT_SEND_POLICY;
    return {
      ...d,
      quietStartHour: read('ZAPI_QUIET_START_HOUR', d.quietStartHour),
      quietEndHour: read('ZAPI_QUIET_END_HOUR', d.quietEndHour),
      minGapSeconds: read('ZAPI_MIN_GAP_SECONDS', d.minGapSeconds),
      gapJitterSeconds: read('ZAPI_GAP_JITTER_SECONDS', d.gapJitterSeconds),
      maxWaitSeconds: read('ZAPI_MAX_WAIT_SECONDS', d.maxWaitSeconds),
      hourlyCapPerChannel: read('ZAPI_HOURLY_CAP', d.hourlyCapPerChannel),
      duplicateWindowHours: read('ZAPI_DUPLICATE_WINDOW_HOURS', d.duplicateWindowHours),
      spreadMaxGroups: read('ZAPI_SPREAD_MAX_GROUPS', d.spreadMaxGroups),
      spreadWindowMinutes: read('ZAPI_SPREAD_WINDOW_MINUTES', d.spreadWindowMinutes),
    };
  }
}
