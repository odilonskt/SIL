import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'crypto';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { Marketplace } from '../../../generated/prisma/client';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { TelegramApiClient } from './telegram-api.client';
import { telegramFriendlyErrorMessage } from './telegram-friendly-error';
import { TelegramProductWizardService } from './telegram-product-wizard.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';

const DEEP_LINK_CODE_TTL_MS = 15 * 60 * 1000;
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;

const HELP_TEXT = [
  'Comandos disponíveis:',
  '/vincular seu@email.com — recebe um código por e-mail pra conectar sua conta',
  '/confirmar 123456 — confirma o código recebido (ou o código do link do painel)',
  '/montarproduto — assistente pra sugerir um produto novo e gerar o link de afiliado',
  '/divulgar — publica um post de divulgação de um produto já aprovado',
  '/gerarlink MARKETPLACE https://... — gera um link de afiliado',
  '/stats — resumo dos seus links de afiliado',
  '/cancelar — cancela o assistente em andamento',
  '/desvincular — desconecta sua conta deste chat',
  '',
  'Em grupos: se sua conta estiver vinculada, cole a URL de um produto suportado que eu já respondo com o link de afiliado.',
].join('\n');

// Detecção de marketplace pela URL, só pra saber qual link tentar gerar
// automaticamente em grupo — a validação de verdade (é mesmo desse
// marketplace, o produto existe etc.) continua sendo feita pelo provider
// oficial dentro de AffiliateLinksService, então um falso positivo aqui só
// resulta num erro tratado, nunca num link errado.
const MARKETPLACE_HOST_PATTERNS: [RegExp, Marketplace][] = [
  [/(^|\.)mercadolivre\.com\.br$/i, 'MERCADO_LIVRE'],
  [/(^|\.)mercadolibre\.com(\.\w+)?$/i, 'MERCADO_LIVRE'],
  [/(^|\.)amazon\.(com|com\.br|com\.mx|com\.au|co\.uk|de|es|fr|it|ca|co\.jp)$/i, 'AMAZON'],
  [/(^|\.)aliexpress\.com$/i, 'ALIEXPRESS'],
  [/(^|\.)shopee\.[a-z.]+$/i, 'SHOPEE'],
  [/(^|\.)ebay\.[a-z.]+$/i, 'EBAY'],
  [/(^|\.)etsy\.com$/i, 'ETSY'],
  [/(^|\.)jd\.com$/i, 'JD_COM'],
  [/(^|\.)rakuten\.co\.jp$/i, 'RAKUTEN'],
];

function detectMarketplace(url: URL): Marketplace | null {
  for (const [pattern, marketplace] of MARKETPLACE_HOST_PATTERNS) {
    if (pattern.test(url.hostname)) {
      return marketplace;
    }
  }
  return null;
}

function extractFirstUrl(text: string): URL | null {
  const match = text.match(/https?:\/\/\S+/);
  if (!match) return null;
  try {
    return new URL(match[0]);
  } catch {
    return null;
  }
}

@Injectable()
export class TelegramBotService {
  private readonly logger = new Logger(TelegramBotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramApiClient,
    private readonly mail: MailService,
    private readonly affiliateLinks: AffiliateLinksService,
    private readonly analytics: AnalyticsService,
    private readonly productWizard: TelegramProductWizardService,
  ) {}

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    const message = update.message;
    const text = message?.text?.trim();
    if (!message || !text || !message.from) {
      return;
    }

    // Identidade de quem mandou a mensagem (funciona igual em chat privado e
    // em grupo) — diferente do chat de resposta, que num grupo é o grupo
    // inteiro, não a pessoa.
    const userTelegramId = String(message.from.id);
    const replyChatId = String(message.chat.id);
    const isGroup = message.chat.type === 'group' || message.chat.type === 'supergroup';

    if (!text.startsWith('/')) {
      if (isGroup) {
        await this.handleGroupMessage(userTelegramId, replyChatId, text, message);
        return;
      }

      // Texto livre em chat privado: só interessa ao assistente
      // conversacional (/montarproduto, /divulgar) — se não há conversa em
      // andamento pra essa conta, ignora silenciosamente (não é comando).
      const linkedUserId = await this.findLinkedUserId(userTelegramId);
      if (linkedUserId && (await this.productWizard.hasActiveState(linkedUserId))) {
        await this.productWizard.handleFreeText(linkedUserId, replyChatId, text);
      }
      return;
    }

    const [command, ...rest] = text.split(/\s+/);
    const arg = rest.join(' ');

    try {
      switch (command.split('@')[0]) {
        case '/start':
          await this.handleStart(userTelegramId, replyChatId, arg);
          break;
        case '/vincular':
          await this.handleVincular(userTelegramId, replyChatId, arg);
          break;
        case '/confirmar':
          await this.handleConfirmar(userTelegramId, replyChatId, arg);
          break;
        case '/desvincular':
          await this.handleDesvincular(userTelegramId, replyChatId);
          break;
        case '/gerarlink':
          await this.handleGerarLink(userTelegramId, replyChatId, rest);
          break;
        case '/stats':
          await this.handleStats(userTelegramId, replyChatId);
          break;
        case '/montarproduto': {
          const userId = await this.requireLinkedUser(userTelegramId, replyChatId);
          if (userId) await this.productWizard.startMontarProduto(userId, replyChatId);
          break;
        }
        case '/divulgar': {
          const userId = await this.requireLinkedUser(userTelegramId, replyChatId);
          if (userId) await this.productWizard.startDivulgar(userId, replyChatId);
          break;
        }
        case '/cancelar': {
          const userId = await this.requireLinkedUser(userTelegramId, replyChatId);
          if (userId) await this.productWizard.cancel(userId, replyChatId);
          break;
        }
        default:
          if (!isGroup) {
            await this.telegram.sendMessage(replyChatId, HELP_TEXT);
          }
      }
    } catch (err) {
      this.logger.error(`Erro processando update do Telegram: ${err}`);
      await this.telegram.sendMessage(
        replyChatId,
        'Ocorreu um erro inesperado. Tente novamente em instantes.',
      );
    }
  }

  private async findLinkedUserId(userTelegramId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { telegramChatId: userTelegramId },
      select: { id: true },
    });
    return user?.id ?? null;
  }

  /**
   * Monitoramento de grupo: se a pessoa que mandou o link já tem a conta
   * vinculada, gera o link de afiliado automaticamente e responde no grupo.
   * Ignora silenciosamente quem não está vinculado — não fica avisando pra
   * não virar spam pro resto do grupo.
   */
  private async handleGroupMessage(
    userTelegramId: string,
    replyChatId: string,
    text: string,
    message: NonNullable<TelegramUpdate['message']>,
  ): Promise<void> {
    const url = extractFirstUrl(text);
    if (!url) return;

    const marketplace = detectMarketplace(url);
    if (!marketplace) return;

    const user = await this.prisma.user.findUnique({
      where: { telegramChatId: userTelegramId },
      select: { id: true },
    });
    if (!user) return;

    try {
      const link = await this.affiliateLinks.create(user.id, {
        marketplace,
        productUrl: url.toString(),
      });
      await this.telegram.sendMessage(replyChatId, `🔗 Link de afiliado: ${link.shortUrl}`, {
        replyToMessageId: message.message_id,
      });
    } catch (err) {
      // Erro em grupo fica só no log — não vale a pena expor "configure seu
      // ID de afiliado" pro grupo inteiro toda vez que alguém erra a URL.
      this.logger.warn(`Não foi possível gerar link automático em grupo: ${err}`);
    }
  }

  /** Gera o código de vínculo usado no link do painel (https://t.me/<bot>?start=<code>). */
  async createDeepLinkCode(userId: string): Promise<string> {
    const rawCode = randomBytes(16).toString('hex');
    await this.storeLinkCode(userId, rawCode, DEEP_LINK_CODE_TTL_MS);
    return rawCode;
  }

  async isLinked(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { telegramChatId: true },
    });
    return Boolean(user?.telegramChatId);
  }

  async unlink(userId: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id: userId },
      data: { telegramChatId: null },
    });
  }

  private async handleStart(
    userTelegramId: string,
    replyChatId: string,
    code: string,
  ): Promise<void> {
    if (!code) {
      await this.telegram.sendMessage(
        replyChatId,
        `Olá! Pra conectar sua conta, gere um link em Configurações no painel ou use /vincular seu@email.com.\n\n${HELP_TEXT}`,
      );
      return;
    }
    await this.confirmCode(userTelegramId, replyChatId, code);
  }

  private async handleVincular(
    userTelegramId: string,
    replyChatId: string,
    email: string,
  ): Promise<void> {
    if (!email) {
      await this.telegram.sendMessage(replyChatId, 'Use: /vincular seu@email.com');
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, isActive: true },
    });

    // Mesma resposta genérica exista ou não o e-mail, pra não permitir
    // enumerar contas cadastradas a partir do bot.
    if (user && user.isActive) {
      const code = randomInt(100000, 1000000).toString();
      await this.storeLinkCode(user.id, code, EMAIL_CODE_TTL_MS);
      try {
        await this.mail.sendTelegramLinkCodeEmail(user.email, code);
      } catch (err) {
        this.logger.error(`Falha ao enviar e-mail de vínculo do Telegram: ${err}`);
      }
    }

    await this.telegram.sendMessage(
      replyChatId,
      'Se esse e-mail existir na nossa base, você vai receber um código. Confirme aqui com /confirmar 123456.',
    );
  }

  private async handleConfirmar(
    userTelegramId: string,
    replyChatId: string,
    code: string,
  ): Promise<void> {
    if (!code) {
      await this.telegram.sendMessage(replyChatId, 'Use: /confirmar 123456');
      return;
    }
    await this.confirmCode(userTelegramId, replyChatId, code);
  }

  private async confirmCode(
    userTelegramId: string,
    replyChatId: string,
    rawCode: string,
  ): Promise<void> {
    const linkCode = await this.prisma.telegramLinkCode.findUnique({
      where: { codeHash: this.hashCode(rawCode) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!linkCode || linkCode.usedAt || linkCode.expiresAt < new Date()) {
      await this.telegram.sendMessage(replyChatId, 'Código inválido ou expirado.');
      return;
    }

    const existingOwner = await this.prisma.user.findUnique({
      where: { telegramChatId: userTelegramId },
      select: { id: true },
    });
    if (existingOwner && existingOwner.id !== linkCode.userId) {
      await this.telegram.sendMessage(
        replyChatId,
        'Você já está vinculado a outra conta. Use /desvincular antes de conectar uma conta diferente.',
      );
      return;
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: linkCode.userId },
        data: { telegramChatId: userTelegramId },
      }),
      this.prisma.telegramLinkCode.update({
        where: { id: linkCode.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          action: 'TELEGRAM_LINKED',
          entity: 'User',
          entityId: linkCode.userId,
          userId: linkCode.userId,
        },
      }),
    ]);

    await this.telegram.sendMessage(
      replyChatId,
      'Conta conectada! Use /gerarlink ou /stats a qualquer momento.',
    );
  }

  private async handleDesvincular(userTelegramId: string, replyChatId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { telegramChatId: userTelegramId },
      select: { id: true },
    });
    if (!user) {
      await this.telegram.sendMessage(replyChatId, 'Este chat não está vinculado a nenhuma conta.');
      return;
    }

    await this.unlink(user.id);
    await this.prisma.auditLog.create({
      data: { action: 'TELEGRAM_UNLINKED', entity: 'User', entityId: user.id, userId: user.id },
    });
    await this.telegram.sendMessage(replyChatId, 'Conta desconectada deste chat.');
  }

  private async handleGerarLink(
    userTelegramId: string,
    replyChatId: string,
    args: string[],
  ): Promise<void> {
    const userId = await this.requireLinkedUser(userTelegramId, replyChatId);
    if (!userId) return;

    const [marketplaceArg, productUrl] = args;
    const marketplace = marketplaceArg?.toUpperCase() as Marketplace | undefined;

    if (!marketplace || !Object.values(Marketplace).includes(marketplace) || !productUrl) {
      await this.telegram.sendMessage(
        replyChatId,
        `Use: /gerarlink MARKETPLACE https://...\nMarketplaces: ${Object.values(Marketplace).join(', ')}`,
      );
      return;
    }

    try {
      new URL(productUrl);
    } catch {
      await this.telegram.sendMessage(replyChatId, 'URL de produto inválida.');
      return;
    }

    try {
      const link = await this.affiliateLinks.create(userId, { marketplace, productUrl });
      await this.telegram.sendMessage(replyChatId, `Link gerado: ${link.shortUrl}`);
    } catch (err) {
      this.logger.error(`Erro ao gerar link via bot: ${err}`);
      await this.telegram.sendMessage(
        replyChatId,
        telegramFriendlyErrorMessage(err, 'Não foi possível gerar o link. Tente novamente.'),
      );
    }
  }

  private async handleStats(userTelegramId: string, replyChatId: string): Promise<void> {
    const userId = await this.requireLinkedUser(userTelegramId, replyChatId);
    if (!userId) return;

    const stats = await this.analytics.getAffiliateLinkAnalytics(userId);
    const top = stats.links
      .slice(0, 5)
      .map((link) => `- ${link.marketplace}: ${link.clicks} cliques`)
      .join('\n');

    await this.telegram.sendMessage(
      replyChatId,
      `Links gerados: ${stats.totalLinks}\nCliques totais: ${stats.totalClicks}${top ? `\n\nTop links:\n${top}` : ''}`,
    );
  }

  private async requireLinkedUser(
    userTelegramId: string,
    replyChatId: string,
  ): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { telegramChatId: userTelegramId },
      select: { id: true },
    });
    if (!user) {
      await this.telegram.sendMessage(
        replyChatId,
        'Conecte sua conta primeiro com /vincular seu@email.com.',
      );
      return null;
    }
    return user.id;
  }

  private async storeLinkCode(userId: string, rawCode: string, ttlMs: number): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlMs);
    await this.prisma.$transaction([
      this.prisma.telegramLinkCode.deleteMany({ where: { userId } }),
      this.prisma.telegramLinkCode.create({
        data: { userId, codeHash: this.hashCode(rawCode), expiresAt },
      }),
    ]);
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
