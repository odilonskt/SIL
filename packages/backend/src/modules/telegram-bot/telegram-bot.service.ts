import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'crypto';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { Marketplace } from '../../../generated/prisma/client';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { TelegramApiClient } from './telegram-api.client';
import { telegramFriendlyErrorMessage } from './telegram-friendly-error';
import { TelegramGroupSettingsService } from './telegram-group-settings.service';
import { TelegramProductWizardService } from './telegram-product-wizard.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';
import { normalizeEmail } from '../shared/mail/normalize-email';

const DEEP_LINK_CODE_TTL_MS = 15 * 60 * 1000;
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;

// Sem I, O, 0, 1 (ambíguos): 32^8 ~ 1,1e12 combinações.
const EMAIL_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMAIL_CODE_LENGTH = 8;
const MAX_CONFIRM_FAILURES = 5;
const ATTEMPTS_WINDOW_S = 15 * 60;
const LOCK_TTL_S = 60 * 60;
const VINCULAR_LIMIT = 3;
const VINCULAR_WINDOW_S = 60 * 60;
const UPDATE_DEDUPE_TTL_S = 24 * 60 * 60;

const LOCKED_MSG = 'Muitas tentativas. Tente novamente em 1 hora.';
const UNAVAILABLE_MSG = 'Serviço temporariamente indisponível. Tente novamente em instantes.';
const INVALID_CODE_MSG = 'Código inválido ou expirado.';
const GENERIC_VINCULAR_MSG =
  'Se esse e-mail existir na nossa base, você vai receber um código. Confirme aqui com /confirmar CODIGO.';

// Comandos que mostram dados da conta ou abrem o assistente (lista de links, números de cliques). Em grupo a
// resposta iria para todos os membros, e o assistente não segue a conversa em grupo (texto livre é ignorado lá),
// então só rodam em chat privado. Em grupo o bot só avisa, sem consultar a conta: a resposta é igual para quem
// tem e para quem não tem vínculo.
const PRIVATE_ONLY_COMMANDS: ReadonlySet<string> = new Set(['/stats', '/divulgar']);
const privateOnlyMessage = (command: string): string =>
  `${command} mostra dados da sua conta e só funciona no chat privado comigo. Abra uma conversa privada com este bot e envie ${command} lá.`;

// /linkauto (BR-CHAN-012): administradores do grupo ligam/desligam o link automático. Quem não é admin só recebe
// o aviso; a confirmação para o admin vai no PRIVADO, e o grupo não vê o que foi consultado ou alterado.
const LINKAUTO_GROUP_ONLY_MSG =
  'O /linkauto configura o link automático de um grupo: envie-o dentro do grupo onde o bot está (só administradores do grupo podem).';
const LINKAUTO_ADMIN_ONLY_MSG = 'Só administradores do grupo podem usar este comando.';
const LINKAUTO_USAGE = [
  'Use no grupo:',
  '/linkauto status — mostra se o link automático está ligado',
  '/linkauto ligar — liga',
  '/linkauto desligar — desliga',
].join('\n');
const LINKAUTO_OPEN_PRIVATE_MSG =
  'Não consegui te responder no privado. Abra uma conversa com este bot, envie /start e repita o comando. Se era ligar ou desligar, a mudança já foi aplicada.';

const HELP_TEXT = [
  'Comandos disponíveis:',
  '/vincular seu@email.com — recebe um código por e-mail pra conectar sua conta',
  '/confirmar CODIGO — confirma o código recebido (ou o código do link do painel)',
  '/montarproduto — assistente pra sugerir um produto novo e gerar o link de afiliado',
  '/divulgar — publica um post de divulgação de um produto já aprovado',
  '/gerarlink MARKETPLACE https://... — gera um link de afiliado',
  '/stats — resumo dos seus links de afiliado',
  '/cancelar — cancela o assistente em andamento',
  '/desvincular — desconecta sua conta deste chat',
  '',
  '/linkauto ligar|desligar|status — (administrador do grupo, dentro do grupo) liga ou desliga o link automático do grupo',
  'Em grupos: se sua conta estiver vinculada, cole a URL de um produto suportado que eu já respondo com o link de afiliado. /stats e /divulgar só funcionam aqui, no privado.',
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
    private readonly redis: RedisService,
    private readonly groupSettings: TelegramGroupSettingsService,
  ) {}

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    const message = update.message;
    const text = message?.text?.trim();
    if (!message || !text || !message.from) {
      return;
    }

    // Reentrega do mesmo update (retry do Telegram ou replay) não executa de novo.
    // Falha aberta: o segredo do webhook é a barreira principal; sem Redis o bot segue de pé.
    try {
      const fresh = await this.redis.client.set(
        `tg:update:${update.update_id}`,
        '1',
        'EX',
        UPDATE_DEDUPE_TTL_S,
        'NX',
      );
      if (fresh !== 'OK') return;
    } catch (err) {
      this.logger.warn(`Redis indisponível no dedupe de update: ${(err as Error).message}`);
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
      const commandName = command.split('@')[0];
      if (isGroup && PRIVATE_ONLY_COMMANDS.has(commandName)) {
        await this.telegram.sendMessage(replyChatId, privateOnlyMessage(commandName), {
          replyToMessageId: message.message_id,
        });
        return;
      }

      switch (commandName) {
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
        case '/linkauto':
          await this.handleLinkAuto(userTelegramId, replyChatId, arg, message, isGroup);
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

    // Administrador do grupo pode ter desligado o link automático (BR-CHAN-012): silêncio total.
    if (!(await this.groupSettings.isAutoLinkEnabled(replyChatId))) return;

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

  /**
   * `/linkauto ligar|desligar|status`: só administrador do grupo, conferido na API do Telegram (`getChatMember`),
   * nunca por algo que venha na mensagem. O id do grupo é o chat do update autenticado pelo webhook. Quem não é
   * admin não descobre nem os argumentos válidos (a checagem vem antes de olhar o argumento). A resposta ao admin
   * vai no privado; se ele nunca abriu conversa com o bot, o Telegram recusa e o grupo recebe só um aviso fixo.
   */
  private async handleLinkAuto(
    userTelegramId: string,
    chatId: string,
    arg: string,
    message: NonNullable<TelegramUpdate['message']>,
    isGroup: boolean,
  ): Promise<void> {
    if (!isGroup) {
      await this.telegram.sendMessage(chatId, LINKAUTO_GROUP_ONLY_MSG);
      return;
    }

    const reply = { replyToMessageId: message.message_id };
    if (!(await this.telegram.isChatAdmin(chatId, userTelegramId))) {
      await this.telegram.sendMessage(chatId, LINKAUTO_ADMIN_ONLY_MSG, reply);
      return;
    }

    const groupName = message.chat.title ? `"${message.chat.title}"` : 'este grupo';
    const action = arg.trim().toLowerCase();
    let confirmation: string;
    if (action === 'ligar' || action === 'desligar') {
      const enabled = action === 'ligar';
      await this.groupSettings.setAutoLink(chatId, enabled, userTelegramId);
      confirmation = enabled
        ? `Link automático LIGADO no grupo ${groupName}: quem tem conta vinculada e cola a URL de um produto suportado recebe o link de afiliado.`
        : `Link automático DESLIGADO no grupo ${groupName}: o bot deixa de responder às URLs coladas ali.`;
    } else if (action === 'status') {
      const enabled = await this.groupSettings.isAutoLinkEnabled(chatId);
      confirmation = `O link automático está ${enabled ? 'LIGADO' : 'DESLIGADO'} no grupo ${groupName}.`;
    } else {
      confirmation = LINKAUTO_USAGE;
    }

    // No privado, o chat com a pessoa tem o mesmo id dela no Telegram.
    const delivered = await this.telegram.sendMessage(userTelegramId, confirmation);
    if (!delivered) {
      await this.telegram.sendMessage(chatId, LINKAUTO_OPEN_PRIVATE_MSG, reply);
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
    email = normalizeEmail(email ?? '');
    if (!email) {
      await this.telegram.sendMessage(replyChatId, 'Use: /vincular seu@email.com');
      return;
    }

    // Limites antes de qualquer consulta ao usuário; contam e-mail existente ou não, e a resposta
    // não muda acima do limite (sem enumeração de contas). Falha fechada se o Redis cair.
    try {
      const emailHash = this.hashCode(email);
      const byTelegram = await this.bump(`tg:vincular:tid:${userTelegramId}`, VINCULAR_WINDOW_S);
      const byEmail = await this.bump(`tg:vincular:email:${emailHash}`, VINCULAR_WINDOW_S);
      if (byTelegram > VINCULAR_LIMIT || byEmail > VINCULAR_LIMIT) {
        await this.telegram.sendMessage(replyChatId, GENERIC_VINCULAR_MSG);
        return;
      }
    } catch (err) {
      this.logger.error(`Redis indisponível no limite de /vincular: ${(err as Error).message}`);
      await this.telegram.sendMessage(replyChatId, UNAVAILABLE_MSG);
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, isActive: true },
    });

    // Mesma resposta genérica exista ou não o e-mail, pra não permitir
    // enumerar contas cadastradas a partir do bot.
    if (user && user.isActive) {
      const code = this.generateEmailCode();
      await this.storeLinkCode(user.id, code, EMAIL_CODE_TTL_MS, userTelegramId);
      try {
        await this.mail.sendTelegramLinkCodeEmail(user.email, code);
      } catch (err) {
        this.logger.error(`Falha ao enviar e-mail de vínculo do Telegram: ${err}`);
      }
    }

    await this.telegram.sendMessage(replyChatId, GENERIC_VINCULAR_MSG);
  }

  private async handleConfirmar(
    userTelegramId: string,
    replyChatId: string,
    code: string,
  ): Promise<void> {
    if (!code) {
      await this.telegram.sendMessage(replyChatId, 'Use: /confirmar CODIGO');
      return;
    }
    await this.confirmCode(userTelegramId, replyChatId, code);
  }

  private async confirmCode(
    userTelegramId: string,
    replyChatId: string,
    rawCode: string,
  ): Promise<void> {
    const attemptsKey = `tg:attempts:${userTelegramId}`;
    try {
      // Bloqueio é conferido antes do banco: com o telegramId travado nem o código certo é consultado.
      if (await this.redis.client.get(`tg:lock:${userTelegramId}`)) {
        await this.telegram.sendMessage(replyChatId, LOCKED_MSG);
        return;
      }
    } catch (err) {
      this.logger.error(`Redis indisponível na confirmação do Telegram: ${(err as Error).message}`);
      await this.telegram.sendMessage(replyChatId, UNAVAILABLE_MSG);
      return;
    }

    const linkCode = await this.prisma.telegramLinkCode.findFirst({
      where: {
        codeHash: this.hashCode(rawCode),
        OR: [{ telegramId: null }, { telegramId: userTelegramId }],
      },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!linkCode || linkCode.usedAt || linkCode.expiresAt < new Date()) {
      try {
        const failures = await this.bump(attemptsKey, ATTEMPTS_WINDOW_S);
        if (failures >= MAX_CONFIRM_FAILURES) {
          await this.redis.client.set(`tg:lock:${userTelegramId}`, '1', 'EX', LOCK_TTL_S);
          await this.redis.client.del(attemptsKey);
        }
      } catch (err) {
        this.logger.error(
          `Redis indisponível ao contar erro de confirmação: ${(err as Error).message}`,
        );
        await this.telegram.sendMessage(replyChatId, UNAVAILABLE_MSG);
        return;
      }
      await this.telegram.sendMessage(replyChatId, INVALID_CODE_MSG);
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

    await this.redis.client.del(attemptsKey).catch(() => undefined);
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

  private async storeLinkCode(
    userId: string,
    rawCode: string,
    ttlMs: number,
    telegramId?: string,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlMs);
    // Código por e-mail: um pendente por telegramId (não apaga os do dono do e-mail, senão qualquer
    // um invalidaria o código dele). Código do painel: um por usuário, sem telegramId.
    const stale = telegramId ? { telegramId } : { userId };
    await this.prisma.$transaction([
      this.prisma.telegramLinkCode.deleteMany({ where: stale }),
      this.prisma.telegramLinkCode.create({
        data: {
          userId,
          codeHash: this.hashCode(rawCode),
          expiresAt,
          telegramId: telegramId ?? null,
        },
      }),
    ]);
  }

  private generateEmailCode(): string {
    let code = '';
    for (let i = 0; i < EMAIL_CODE_LENGTH; i++) {
      code += EMAIL_CODE_ALPHABET[randomInt(EMAIL_CODE_ALPHABET.length)];
    }
    return code;
  }

  /** INCR com janela fixa; o TTL só é definido na primeira soma. Lança se o Redis falhar. */
  private async bump(key: string, ttlSeconds: number): Promise<number> {
    const count = await this.redis.client.incr(key);
    if (count === 1) await this.redis.client.expire(key, ttlSeconds);
    return count;
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
