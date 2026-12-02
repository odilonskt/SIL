import { Injectable, Logger, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { GroupMessageSource, MonitorRepository, RiskConsent } from '../domain/monitor.ports';
import { GroupMessageIntakeService } from './group-message-intake.service';

/** Usuários retomados ao subir, e quantos ao mesmo tempo: cada retomada abre uma sessão do WhatsApp. */
const BOOTSTRAP_MAX_USERS = 1000;
const BOOTSTRAP_CONCURRENCY = 5;

/**
 * Liga e desliga a escuta de grupos por usuário. Só escuta quando há monitor ATIVO com fonte de grupo E o termo de
 * risco foi aceito E a sessão está conectada; fora disso nenhuma mensagem do usuário é lida. Idempotente: pode ser
 * chamado a cada mudança de monitor.
 */
@Injectable()
export class GroupListeningService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(GroupListeningService.name);

  constructor(
    private readonly monitors: MonitorRepository,
    private readonly consent: RiskConsent,
    private readonly source: GroupMessageSource,
    private readonly intake: GroupMessageIntakeService,
  ) {}

  onModuleInit(): void {
    this.source.subscribe(async (message) => {
      await this.intake.handle(message);
    });
    // Monitor criado com a sessão fora do ar: assim que ela conecta, a escuta liga sozinha.
    this.source.onReady((userId) => this.refresh(userId));
  }

  /** Sem esperar: retomar a sessão pode levar segundos e não pode travar nem quebrar a subida. */
  onApplicationBootstrap(): void {
    void this.resumeAll().catch(() => this.logger.warn('Falha ao retomar a escuta de grupos'));
  }

  async sync(userId: string): Promise<void> {
    const groupIds = await this.monitors.listActiveGroupIds(userId);
    if (groupIds.length === 0 || !(await this.consent.hasAccepted(userId))) {
      this.source.stop(userId);
      return;
    }
    await this.source.listen(userId, groupIds);
  }

  /** Versão que nunca lança nem espera, para os casos de uso do dono chamarem sem travar a requisição. */
  refresh(userId: string): void {
    void this.sync(userId).catch(() => this.logger.warn('Falha ao atualizar a escuta de grupos'));
  }

  private async resumeAll(): Promise<void> {
    const users = await this.monitors.listUsersWithActiveGroups(BOOTSTRAP_MAX_USERS);
    for (let i = 0; i < users.length; i += BOOTSTRAP_CONCURRENCY) {
      const batch = users.slice(i, i + BOOTSTRAP_CONCURRENCY);
      await Promise.all(
        batch.map((userId) =>
          this.sync(userId).catch(() =>
            this.logger.warn('Falha ao retomar a escuta de um usuário'),
          ),
        ),
      );
    }
  }
}
