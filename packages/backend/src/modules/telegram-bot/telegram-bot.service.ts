import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes, randomInt } from 'crypto';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { SocialConnectionsService } from '../automation/social-connections.service';
import { Marketplace } from '../../../generated/prisma/client';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { TelegramApiClient } from './telegram-api.client';
import { telegramFriendlyErrorMessage } from './telegram-friendly-error';
import { TelegramProductWizardService } from './telegram-product-wizard.service';
import { TelegramMessage, TelegramUpdate } from './interfaces/telegram-update.interface';
import { normalizeEmail } from '../shared/mail/normalize-email';

const DEEP_LINK_CODE_TTL_MS = 15 * 60 * 1000;
const CONNECT_CODE_TTL_S = 15 * 60;
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;

// Sem I, O, 0, 1 (ambíguos): 32^8 ~ 1,1e12 combinações.
const EMAIL_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMAIL_CODE_LENGTH = 8;
const MAX_CONFIRM_FAILURES = 5;
const ATTEMPTS_WINDOW_S = 15 * 60;
const LOCK_TTL_S = 60 * 60;
const VINCULAR_LIMIT = 3;
const VINCULAR_WINDOW_S = 60 * 60;

const LOCKED_MSG = 'Muitas tentativas. Tente novamente em 1 hora.';
const UNAVAILABLE_MSG = 'Serviço temporariamente indisponível. Tente novamente em instantes.';
const INVALID_CODE_MSG = 'Código inválido ou expirado.';
// Igual para e-mail inexistente, inativo ou não verificado (sem enumeração); o aviso da verificação vale para todos.
const GENERIC_VINCULAR_MSG =
  'Se esse e-mail existir na nossa base e estiver verificado, você vai receber um código. Confirme aqui com /confirmar CODIGO.';
const NOT_VERIFIED_MSG =
  'O e-mail desta conta ainda não foi verificado. Confirme o e-mail pelo link que enviamos e tente de novo.';
// Respostas a quem não tem conta vinculada: teto por identificador, depois silêncio.
const UNLINKED_LIMIT = 10;
const UNLINKED_WINDOW_S = 60 * 60;

// Comandos que mostram dados da conta ou abrem o assistente (lista de links, números de cliques). Em grupo a
// resposta iria para todos os membros, e o assistente não segue a conversa em grupo (texto livre é ignorado lá),
// então só rodam em chat privado. Em grupo o bot só avisa, sem consultar a conta: a resposta é igual para quem
// tem e para quem não tem vínculo.
const PRIVATE_ONLY_COMMANDS: ReadonlySet<string> = new Set(['/stats', '/divulgar']);
const privateOnlyMessage = (command: string): string =>
  `${command} mostra dados da sua conta e só funciona no chat privado comigo. Abra uma conversa privada com este bot e envie ${command} lá.`;

const HELP_TEXT = [
  'Comandos disponíveis:',
  '/vincular seu@email.com — recebe um código por e-mail pra conectar sua conta',
  '/confirmar CODIGO — confirma o código recebido (ou o código do link do painel)',
  '/conectar CODIGO — no grupo ou canal, conecta o chat à sua conta (o código vem do painel)',
  '/montarproduto — assistente pra sugerir um produto novo e gerar o link de afiliado',
  '/divulgar — publica um post de divulgação de um produto já aprovado',
  '/gerarlink MARKETPLACE https://... — gera um link de afiliado',
  '/stats — resumo dos seus links de afiliado',
  '/cancelar — cancela o assistente em andamento',
  '/desvincular — desconecta sua conta deste chat',
  '',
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
    private readonly socialConnections: SocialConnectionsService,
    // Opcional para os specs que montam o serviço sem Nest; em produção o ConfigService é global.
    @Optional() private readonly config?: ConfigService,
  ) {}

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    if (update.my_chat_member) {
      await this.handleMyChatMember(update.my_chat_member);
      return;
    }
    if (update.channel_post) {
      await this.handleChannelPost(update.channel_post);
      return;
    }
    const message = update.message;
    const text = message?.text?.trim();
    if (!message || !text || !message.from) {
      return;
    }

    // Dedupe de update_id fica só no controller (claimOnce + release em falha): uma chave, um lugar.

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
          // Em grupo o código de vínculo ficaria visível a todos (e `?startgroup=` do convite dispara /start): só
          // vale no privado.
          if (!isGroup) await this.handleStart(userTelegramId, replyChatId, arg);
          break;
        case '/vincular':
          await this.handleVincular(userTelegramId, replyChatId, arg);
          break;
        case '/confirmar':
          await this.handleConfirmar(userTelegramId, replyChatId, arg);
          break;
        case '/conectar':
          await this.handleConectar(message, arg);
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
      // Só a mensagem: o objeto de erro inteiro pode carregar URL/corpo de requisição.
      this.logger.error(`Erro processando update do Telegram: ${(err as Error).message}`);
      try {
        await this.telegram.sendMessage(
          replyChatId,
          'Ocorreu um erro inesperado. Tente novamente em instantes.',
        );
      } catch {
        // A falha que importa para o controller é a original (trabalho x resposta), não a do aviso de erro.
        throw err;
      }
    }
  }

  /** Código de uso único (15 min) que amarra a conexão do grupo/canal ao usuário que o gerou (BR-CHAN-019). */
  async createConnectCode(userId: string): Promise<string> {
    const code = randomBytes(16).toString('hex');
    await this.redis.client.set(this.connectKey(code), userId, 'EX', CONNECT_CODE_TTL_S);
    return code;
  }

  private connectKey(code: string): string {
    return `tg:connect:${this.hashCode(code)}`;
  }

  /**
   * `/conectar CODIGO` no grupo ou canal. Grupo: o remetente precisa ser o dono do código, ter a conta vinculada e ser
   * administrador do chat (`getChatMember`). Canal: só administrador posta, então a postagem já prova isso e o código
   * amarra o usuário. O código só é gasto depois de tudo validado, para um membro comum não queimar o do admin.
   */
  private async handleConectar(message: TelegramMessage, rawCode: string): Promise<void> {
    const chatId = String(message.chat.id);
    const reply = (text: string) =>
      this.telegram.sendMessage(chatId, text, { replyToMessageId: message.message_id });
    // Recusas têm teto por remetente (no canal, por chat): sem isso qualquer membro faria o bot responder a cada
    // `/conectar x`. Passado o teto o bot fica em silêncio; Redis fora também (falha fechada).
    const deny = async (text: string) => {
      try {
        const who = message.from ? `u${message.from.id}` : `c${chatId}`;
        if ((await this.bump(`tg:conectar:deny:${who}`, UNLINKED_WINDOW_S)) > UNLINKED_LIMIT)
          return;
      } catch {
        return;
      }
      await reply(text);
    };

    if (message.chat.type === 'private') {
      await deny('Envie /conectar CODIGO dentro do grupo ou canal onde o bot foi adicionado.');
      return;
    }
    const code = rawCode.trim();
    if (!code) {
      await deny('Use: /conectar CODIGO (gere o código no painel, em Bots).');
      return;
    }

    let ownerId: string | null;
    try {
      ownerId = await this.redis.client.get(this.connectKey(code));
    } catch (err) {
      this.logger.error(`Redis indisponível no /conectar: ${(err as Error).message}`);
      await deny(UNAVAILABLE_MSG);
      return;
    }
    if (!ownerId) {
      await deny(INVALID_CODE_MSG);
      return;
    }

    if (message.chat.type !== 'channel') {
      const senderId = message.from ? String(message.from.id) : null;
      const senderUserId = senderId ? await this.findLinkedUserId(senderId) : null;
      if (!senderId || !senderUserId) {
        await deny('Conecte sua conta primeiro, no privado comigo: /vincular seu@email.com.');
        return;
      }
      // Código de outra conta responde igual a código inválido: não confirma que ele existe.
      if (senderUserId !== ownerId) {
        await deny(INVALID_CODE_MSG);
        return;
      }
      const status = await this.telegram.getChatMemberStatus(chatId, senderId);
      if (status !== 'creator' && status !== 'administrator') {
        await deny('Só administradores do grupo podem conectá-lo.');
        return;
      }
    }

    // Uso único: quem apagar a chave primeiro conecta; a segunda tentativa cai como código inválido.
    if ((await this.redis.client.del(this.connectKey(code))) === 0) {
      await deny(INVALID_CODE_MSG);
      return;
    }

    try {
      const label = message.chat.title?.trim().slice(0, 80) || 'Telegram';
      const result = await this.socialConnections.connectViaPlatformBot(
        ownerId,
        'TELEGRAM',
        chatId,
        label,
      );
      await reply(
        result.alreadyConnected
          ? 'Este chat já está conectado à sua conta.'
          : 'Pronto! Este chat foi conectado. Escolha-o como destino nas suas automações.',
      );
    } catch (err) {
      if (err instanceof ConflictException) {
        await deny('Este chat já está conectado a outra conta.');
      } else if (err instanceof ForbiddenException) {
        // Mensagem do plano (limite de conexões ou plataforma fora do plano), escrita por nós.
        await deny(err.message);
      } else {
        throw err;
      }
    }
  }

  /** Postagem em canal: só o `/conectar` interessa. Canal não tem remetente: ver `handleConectar`. */
  private async handleChannelPost(post: TelegramMessage): Promise<void> {
    const [command, ...rest] = (post.text ?? '').trim().split(/\s+/);
    if (command.split('@')[0] !== '/conectar') return;
    await this.handleConectar({ ...post, chat: { ...post.chat, type: 'channel' } }, rest.join(' '));
  }

  /** O bot saiu ou foi removido de um chat: pausa as conexões feitas por ele (BR-CHAN-019). */
  private async handleMyChatMember(
    update: NonNullable<TelegramUpdate['my_chat_member']>,
  ): Promise<void> {
    const status = update.new_chat_member?.status;
    if (status !== 'left' && status !== 'kicked') return;
    const revoked = await this.socialConnections.revokePlatformBotChat(
      'TELEGRAM',
      String(update.chat.id),
    );
    if (revoked > 0) {
      this.logger.log(
        `Bot removido do chat ${update.chat.id}: ${revoked} conexão(ões) pausada(s).`,
      );
    }
  }

  /**
   * O usuário do SIL que este Telegram representa, ou `null` (BR-CHAN-021). Todo comando que age pela conta passa por
   * aqui: só conta ativa e com e-mail verificado conta como cadastro. Conta vinculada antes da verificação deixa de
   * valer até o e-mail ser confirmado (sem verificação a pessoa também não entra no painel, #76).
   */
  private async findLinkedUserId(userTelegramId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { telegramChatId: userTelegramId },
      select: { id: true, isActive: true, emailVerifiedAt: true },
    });
    return user && user.isActive && user.emailVerifiedAt ? user.id : null;
  }

  /** Texto para quem fala com o bot sem cadastro: o caminho de cadastro e de vínculo, sem dado de ninguém. */
  private notLinkedMessage(): string {
    const base = this.config?.get<string>('FRONTEND_URL');
    const signup = base ? ` em ${base.replace(/\/+$/, '')}/register` : '';
    return `Este bot é do SIL. Crie sua conta${signup}, confirme o e-mail e conecte aqui com /vincular seu@email.com.`;
  }

  /**
   * Resposta a quem não tem conta vinculada. É igual para qualquer pessoa e tem teto por identificador: passado o
   * teto o bot fica em silêncio (nem varredura nem spam em loop). Falha fechada se o Redis cair.
   */
  private async replyNotLinked(userTelegramId: string, replyChatId: string): Promise<void> {
    try {
      const count = await this.bump(`tg:unlinked:${userTelegramId}`, UNLINKED_WINDOW_S);
      if (count > UNLINKED_LIMIT) return;
    } catch (err) {
      this.logger.error(
        `Redis indisponível no limite de não vinculados: ${(err as Error).message}`,
      );
      return;
    }
    await this.telegram.sendMessage(replyChatId, this.notLinkedMessage());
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

    const userId = await this.findLinkedUserId(userTelegramId);
    if (!userId) return;

    try {
      const link = await this.affiliateLinks.create(userId, {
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
      select: { id: true, email: true, isActive: true, emailVerifiedAt: true },
    });

    // Mesma resposta genérica exista ou não o e-mail (ou não esteja verificado), pra não permitir
    // enumerar contas cadastradas a partir do bot (BR-CHAN-021).
    if (user && user.isActive && user.emailVerifiedAt) {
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

    // Quem tem o código é o dono da conta (e-mail ou painel), então avisar não revela nada a terceiros. Conta
    // desativada ou sem e-mail verificado não vincula (BR-CHAN-021).
    const codeOwner = await this.prisma.user.findUnique({
      where: { id: linkCode.userId },
      select: { isActive: true, emailVerifiedAt: true },
    });
    if (!codeOwner || !codeOwner.isActive || !codeOwner.emailVerifiedAt) {
      await this.telegram.sendMessage(replyChatId, NOT_VERIFIED_MSG);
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
    const userId = await this.findLinkedUserId(userTelegramId);
    if (!userId) {
      await this.replyNotLinked(userTelegramId, replyChatId);
      return null;
    }
    return userId;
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
