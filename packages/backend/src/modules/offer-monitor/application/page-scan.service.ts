import { Injectable, Logger } from '@nestjs/common';
import {
  ListingFetcher,
  MonitorPolicySource,
  MonitorRepository,
  ScanHostGate,
} from '../domain/monitor.ports';
import { AbuseGuardService } from './abuse-guard.service';
import { OfferIntakeService } from './offer-intake.service';

/** Páginas lidas por rodada do agendador. */
const SCAN_BATCH = 20;

/**
 * Caso de uso "ler as páginas de listagem vencidas". Só lê a LISTAGEM que o usuário informou e entrega os links à
 * fila; título e preço vêm depois, dos providers oficiais. Boa cidadania: um site por vez entre todos os usuários
 * (`ScanHostGate`), e o primeiro sinal de bloqueio (robots, 403, 429, CAPTCHA) PARA a página: não há segunda tentativa
 * automática nem forma de contornar, o usuário decide.
 */
@Injectable()
export class PageScanService {
  private readonly logger = new Logger(PageScanService.name);

  constructor(
    private readonly monitors: MonitorRepository,
    private readonly fetcher: ListingFetcher,
    private readonly gate: ScanHostGate,
    private readonly intake: OfferIntakeService,
    private readonly abuse: AbuseGuardService,
    private readonly policy: MonitorPolicySource,
  ) {}

  /** Quantas páginas foram lidas. */
  async scanDue(now: Date = new Date()): Promise<number> {
    const scan = this.policy.scan();
    const before = new Date(now.getTime() - scan.minIntervalMinutes * 60_000);
    let scanned = 0;

    for (const due of await this.monitors.listDueScanSources(before, SCAN_BATCH)) {
      if (await this.abuse.isLockedOut(due.monitor.userId)) {
        continue;
      }
      const host = hostOf(due.url);
      if (host === null || !(await this.gate.acquire(host, scan.hostGapSeconds))) {
        continue;
      }
      try {
        await this.scanOne(due.monitor, due.sourceId, due.url, now, scan.maxLinksPerPage);
        scanned += 1;
      } catch (error) {
        this.logger.error(
          `fonte ${due.sourceId}: leitura falhou: ${error instanceof Error ? error.name : 'erro'}`,
        );
      }
    }
    return scanned;
  }

  private async scanOne(
    monitor: Parameters<OfferIntakeService['intake']>[0],
    sourceId: string,
    url: string,
    now: Date,
    maxLinks: number,
  ): Promise<void> {
    const result = await this.fetcher.fetchLinks(url, maxLinks);
    if (result.ok === false) {
      // Erro passageiro (rede, 5xx) tenta de novo no próximo intervalo; qualquer outro motivo PARA a página.
      const blocked = result.reason !== 'HTTP_ERROR';
      await this.monitors.updateSource(sourceId, {
        status: blocked ? 'BLOCKED_BY_SITE' : undefined,
        lastError: result.reason,
        lastRunAt: now,
      });
      return;
    }
    await this.monitors.updateSource(sourceId, { lastError: null, lastRunAt: now });
    await this.intake.intake(monitor, result.urls, now);
  }
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}
