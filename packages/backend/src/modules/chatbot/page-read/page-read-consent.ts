import { PrismaService } from '../../shared/prisma/prisma.service';
import { PAGE_READ_TERM_VERSION } from './page-read-hosts';

/** Porta do aceite do termo de risco da leitura de página (BR-CHAT-012). Falha fechada: sem registro, não aceitou. */
export abstract class PageReadConsent {
  abstract hasAccepted(userId: string): Promise<boolean>;
  abstract accept(userId: string): Promise<void>;
  abstract revoke(userId: string): Promise<void>;
}

export const PAGE_READ_OPT_IN_ACTION = 'CHATBOT_PAGE_READ_OPT_IN';
export const PAGE_READ_OPT_OUT_ACTION = 'CHATBOT_PAGE_READ_OPT_OUT';
const ENTITY = 'ChatbotPageRead';

/**
 * Registro no `AuditLog` existente (sem migração; o aceite guarda a versão do termo em `entityId`). O estado é a linha
 * MAIS RECENTE entre aceite e revogação do usuário. Se o log for purgado, o aceite some e o usuário aceita de novo
 * (falha fechada).
 *
 * shortcut: estado derivado do log de auditoria em vez de coluna/tabela própria (a fase 1 não migra schema); se o
 * aceite precisar de consulta rápida ou de relatório, mover para tabela própria como `ZapiConsent`.
 */
export class AuditLogPageReadConsent extends PageReadConsent {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hasAccepted(userId: string): Promise<boolean> {
    // Só vale o aceite da versão atual do termo (um aceite antigo não vale para o termo novo); a revogação vale sempre.
    const last = await this.prisma.auditLog.findFirst({
      where: {
        userId,
        OR: [
          { action: PAGE_READ_OPT_OUT_ACTION },
          { action: PAGE_READ_OPT_IN_ACTION, entityId: PAGE_READ_TERM_VERSION },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { action: true, createdAt: true },
    });
    if (last?.action !== PAGE_READ_OPT_IN_ACTION) return false;
    // Duplo clique: aceite e revogação no mesmo instante não têm ordem, qualquer que seja o número de linhas empatadas;
    // uma revogação com `createdAt >= ` o do aceite mais recente derruba o opt-in (falha fechada).
    const revoked = await this.prisma.auditLog.findFirst({
      where: { userId, action: PAGE_READ_OPT_OUT_ACTION, createdAt: { gte: last.createdAt } },
      select: { id: true },
    });
    return !revoked;
  }

  async accept(userId: string): Promise<void> {
    await this.record(userId, PAGE_READ_OPT_IN_ACTION, PAGE_READ_TERM_VERSION);
  }

  async revoke(userId: string): Promise<void> {
    await this.record(userId, PAGE_READ_OPT_OUT_ACTION, null);
  }

  private async record(userId: string, action: string, entityId: string | null): Promise<void> {
    await this.prisma.auditLog.create({ data: { userId, action, entity: ENTITY, entityId } });
  }
}
