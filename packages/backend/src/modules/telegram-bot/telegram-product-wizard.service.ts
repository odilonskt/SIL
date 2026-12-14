import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Marketplace, Prisma } from '../../../generated/prisma/client';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { CategoriesService } from '../categories/categories.service';
import { ComposerService } from '../composer/composer.service';
import { SalesPostsService } from '../automation/sales-posts.service';
import { ProductsService } from '../products/products.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { TelegramApiClient } from './telegram-api.client';
import { telegramFriendlyErrorMessage } from './telegram-friendly-error';

type WizardStep =
  | 'PRODUCT_NAME'
  | 'PRODUCT_DESCRIPTION'
  | 'PRODUCT_CATEGORY'
  | 'PRODUCT_URL'
  | 'PRODUCT_MARKETPLACE_MANUAL'
  | 'DIVULGAR_LINK'
  | 'DIVULGAR_CHANNEL'
  | 'DIVULGAR_MESSAGE'
  | 'COLAR_LISTA'
  | 'COLAR_CONFIRMA';

interface LinkChoice {
  affiliateLinkId: string;
  label: string;
}

interface ConnectionChoice {
  connectionId: string;
  label: string;
}

interface WizardDraft {
  name?: string;
  description?: string;
  categoryId?: string;
  productUrl?: string;
  linkChoices?: LinkChoice[];
  affiliateLinkId?: string;
  connectionChoices?: ConnectionChoice[];
  connectionId?: string;
  colarUrl?: string;
  templateId?: string;
  channelListId?: string;
  listChoices?: { id: string; label: string; name?: string }[];
  idempotencyKey?: string;
}

// Mesma detecção de marketplace por host do fluxo de grupo
// (telegram-bot.service.ts) — reaproveitada aqui pra não pedir ao usuário
// pra digitar o marketplace quando dá pra inferir da própria URL colada.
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

function detectMarketplaceFromUrl(url: URL): Marketplace | null {
  for (const [pattern, marketplace] of MARKETPLACE_HOST_PATTERNS) {
    if (pattern.test(url.hostname)) {
      return marketplace;
    }
  }
  return null;
}

// Mesmo critério do PlanFeatureGuard (BR-PUB-003): publicar é recurso pago. O guard só roda em rota HTTP, então o bot
// precisa conferir por conta própria (SalesPostsService.create não olha `automaticModeEnabled`).
const DIVULGAR_PLAN_REQUIRED_MESSAGE =
  'Divulgar pelo bot é um recurso dos planos Profissional e Agência com assinatura ativa. Veja os planos no painel.';

/**
 * Assistente conversacional "/montarproduto" (sugere um Product novo pro
 * catálogo + gera o AffiliateLink) e "/divulgar" (publica um SalesPost a
 * partir de um link já aprovado). Mantém o estado em
 * TelegramConversationState — uma linha por usuário, nunca mais de uma
 * conversa em andamento.
 *
 * Responsabilidade separada de TelegramBotService (que cuida de
 * vínculo/roteamento de comando) pra manter cada classe com um motivo só
 * de mudar — SRP.
 */
@Injectable()
export class TelegramProductWizardService {
  private readonly logger = new Logger(TelegramProductWizardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramApiClient,
    private readonly categories: CategoriesService,
    private readonly affiliateLinks: AffiliateLinksService,
    private readonly salesPosts: SalesPostsService,
    private readonly products: ProductsService,
    private readonly planAccess: PlanAccessService,
    private readonly composer: ComposerService,
  ) {}

  async hasActiveState(userId: string): Promise<boolean> {
    const state = await this.prisma.telegramConversationState.findUnique({
      where: { userId },
      select: { id: true },
    });
    return Boolean(state);
  }

  async cancel(userId: string, replyChatId: string): Promise<void> {
    await this.clearState(userId);
    await this.telegram.sendMessage(replyChatId, 'Operação cancelada.');
  }

  async startMontarProduto(userId: string, replyChatId: string): Promise<void> {
    await this.setState(userId, 'PRODUCT_NAME', {});
    await this.telegram.sendMessage(
      replyChatId,
      'Vamos cadastrar um produto novo! Qual o nome dele? (a qualquer momento, /cancelar)',
    );
  }

  async startDivulgar(userId: string, replyChatId: string): Promise<void> {
    if (!(await this.planAccess.hasAutomationAccess(userId))) {
      await this.telegram.sendMessage(replyChatId, DIVULGAR_PLAN_REQUIRED_MESSAGE);
      return;
    }

    const links = await this.prisma.affiliateLink.findMany({
      where: { userId, product: { status: 'APPROVED' } },
      select: {
        id: true,
        marketplace: true,
        product: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    if (links.length === 0) {
      await this.telegram.sendMessage(
        replyChatId,
        'Você ainda não tem nenhum link de afiliado de produto aprovado. Use /montarproduto pra sugerir um, ou /gerarlink pra um produto já existente.',
      );
      return;
    }

    const linkChoices: LinkChoice[] = links.map((link) => ({
      affiliateLinkId: link.id,
      label: `${link.product?.name ?? 'Produto'} (${link.marketplace})`,
    }));

    await this.setState(userId, 'DIVULGAR_LINK', { linkChoices });
    await this.telegram.sendMessage(
      replyChatId,
      `Qual link você quer divulgar? Responda com o número:\n${this.formatChoices(linkChoices.map((c) => c.label))}`,
    );
  }

  async handleFreeText(userId: string, replyChatId: string, text: string): Promise<void> {
    const state = await this.prisma.telegramConversationState.findUnique({
      where: { userId },
      select: { step: true, draft: true },
    });
    if (!state) return;

    const step = state.step as WizardStep;
    const draft = (state.draft ?? {}) as WizardDraft;

    try {
      switch (step) {
        case 'PRODUCT_NAME':
          await this.onProductName(userId, replyChatId, text, draft);
          break;
        case 'PRODUCT_DESCRIPTION':
          await this.onProductDescription(userId, replyChatId, text, draft);
          break;
        case 'PRODUCT_CATEGORY':
          await this.onProductCategory(userId, replyChatId, text, draft);
          break;
        case 'PRODUCT_URL':
          await this.onProductUrl(userId, replyChatId, text, draft);
          break;
        case 'PRODUCT_MARKETPLACE_MANUAL':
          await this.onProductMarketplaceManual(userId, replyChatId, text, draft);
          break;
        case 'DIVULGAR_LINK':
          await this.onDivulgarLink(userId, replyChatId, text, draft);
          break;
        case 'DIVULGAR_CHANNEL':
          await this.onDivulgarChannel(userId, replyChatId, text, draft);
          break;
        case 'DIVULGAR_MESSAGE':
          await this.onDivulgarMessage(userId, replyChatId, text, draft);
          break;
        case 'COLAR_LISTA':
          await this.onColarLista(userId, replyChatId, text, draft);
          break;
        case 'COLAR_CONFIRMA':
          await this.onColarConfirma(userId, replyChatId, text, draft);
          break;
      }
    } catch (err) {
      this.logger.error(`Erro no assistente conversacional (${step}): ${err}`);
      await this.clearState(userId);
      await this.telegram.sendMessage(
        replyChatId,
        'Ocorreu um erro inesperado. Operação cancelada — pode começar de novo quando quiser.',
      );
    }
  }

  // --- /montarproduto ---

  private async onProductName(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    if (text.length < 2) {
      await this.telegram.sendMessage(replyChatId, 'Nome muito curto. Qual o nome do produto?');
      return;
    }
    await this.setState(userId, 'PRODUCT_DESCRIPTION', { ...draft, name: text });
    await this.telegram.sendMessage(replyChatId, 'Descreva o produto em poucas palavras.');
  }

  private async onProductDescription(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    if (text.length < 5) {
      await this.telegram.sendMessage(replyChatId, 'Descrição muito curta. Descreva o produto.');
      return;
    }
    const categories = await this.categories.findAll();
    await this.setState(userId, 'PRODUCT_CATEGORY', { ...draft, description: text });
    await this.telegram.sendMessage(
      replyChatId,
      `Qual categoria? Responda com o nome exatamente como aparece:\n${categories.map((c) => `- ${c.name}`).join('\n')}`,
    );
  }

  private async onProductCategory(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    const categories = await this.categories.findAll();
    const match = categories.find((c) => c.name.toLowerCase() === text.toLowerCase());
    if (!match) {
      await this.telegram.sendMessage(
        replyChatId,
        `Categoria não encontrada. Responda com um destes nomes:\n${categories.map((c) => `- ${c.name}`).join('\n')}`,
      );
      return;
    }
    await this.setState(userId, 'PRODUCT_URL', { ...draft, categoryId: match.id });
    await this.telegram.sendMessage(
      replyChatId,
      'Agora cole a URL do produto em um marketplace suportado (Mercado Livre, Amazon, Shopee, AliExpress, eBay, Etsy...).',
    );
  }

  private async onProductUrl(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    let url: URL;
    try {
      url = new URL(text.trim());
    } catch {
      await this.telegram.sendMessage(replyChatId, 'URL inválida. Cole a URL completa do produto.');
      return;
    }

    const marketplace = detectMarketplaceFromUrl(url);
    const nextDraft = { ...draft, productUrl: url.toString() };

    if (marketplace) {
      await this.finishMontarProduto(userId, replyChatId, nextDraft, marketplace);
      return;
    }

    await this.setState(userId, 'PRODUCT_MARKETPLACE_MANUAL', nextDraft);
    await this.telegram.sendMessage(
      replyChatId,
      `Não consegui identificar o marketplace pela URL. Responda com um destes:\n${Object.values(Marketplace).join(', ')}`,
    );
  }

  private async onProductMarketplaceManual(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    const marketplace = text.trim().toUpperCase() as Marketplace;
    if (!Object.values(Marketplace).includes(marketplace)) {
      await this.telegram.sendMessage(
        replyChatId,
        `Marketplace não reconhecido. Responda com um destes:\n${Object.values(Marketplace).join(', ')}`,
      );
      return;
    }
    await this.finishMontarProduto(userId, replyChatId, draft, marketplace);
  }

  private async finishMontarProduto(
    userId: string,
    replyChatId: string,
    draft: WizardDraft,
    marketplace: Marketplace,
  ): Promise<void> {
    if (!draft.name || !draft.description || !draft.categoryId || !draft.productUrl) {
      await this.clearState(userId);
      await this.telegram.sendMessage(
        replyChatId,
        'Alguma informação ficou faltando. Vamos começar de novo: /montarproduto',
      );
      return;
    }

    await this.clearState(userId);

    let product: Awaited<ReturnType<ProductsService['suggest']>>;
    try {
      product = await this.products.suggest(userId, {
        name: draft.name,
        description: draft.description,
        categoryId: draft.categoryId,
      });
    } catch (err) {
      // Ex.: teto diário de sugestões (429). Sem isto o webhook falharia e o Telegram reenviaria a mesma mensagem.
      this.logger.warn(`Falha ao sugerir produto no assistente: ${err}`);
      await this.telegram.sendMessage(
        replyChatId,
        telegramFriendlyErrorMessage(
          err,
          'Não consegui cadastrar o produto agora. Tente de novo em instantes.',
        ),
      );
      return;
    }

    try {
      const link = await this.affiliateLinks.create(userId, {
        marketplace,
        productUrl: draft.productUrl,
        productId: product.id,
      });
      await this.telegram.sendMessage(
        replyChatId,
        `Produto "${product.name}" cadastrado e aguardando aprovação de um admin. Link de afiliado já gerado: ${link.shortUrl}\n\nAssim que for aprovado, use /divulgar pra publicar.`,
      );
    } catch (err) {
      this.logger.error(`Falha ao gerar link de afiliado no assistente: ${err}`);
      const reason = telegramFriendlyErrorMessage(err, 'não consegui gerar o link agora');
      await this.telegram.sendMessage(
        replyChatId,
        `Produto "${product.name}" cadastrado e aguardando aprovação. ${reason} — depois de aprovado, use /gerarlink ${marketplace} ${draft.productUrl}.`,
      );
    }
  }

  // --- /divulgar ---

  private async onDivulgarLink(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    const choice = this.parseChoice(text, draft.linkChoices?.length ?? 0);
    if (choice === null || !draft.linkChoices) {
      await this.telegram.sendMessage(replyChatId, 'Responda com o número da opção.');
      return;
    }

    const affiliateLinkId = draft.linkChoices[choice].affiliateLinkId;

    const connections = await this.prisma.socialConnection.findMany({
      where: { userId, isActive: true },
      select: { id: true, platform: true, label: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    if (connections.length === 0) {
      await this.clearState(userId);
      await this.telegram.sendMessage(
        replyChatId,
        'Você não tem nenhum canal conectado e ativo. Conecte um canal em Automações no painel antes de divulgar.',
      );
      return;
    }

    const connectionChoices: ConnectionChoice[] = connections.map((c) => ({
      connectionId: c.id,
      label: `${c.platform} — ${c.label}`,
    }));

    await this.setState(userId, 'DIVULGAR_CHANNEL', {
      ...draft,
      affiliateLinkId,
      connectionChoices,
    });
    await this.telegram.sendMessage(
      replyChatId,
      `Em qual canal divulgar? Responda com o número:\n${this.formatChoices(connectionChoices.map((c) => c.label))}`,
    );
  }

  private async onDivulgarChannel(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    const choice = this.parseChoice(text, draft.connectionChoices?.length ?? 0);
    if (choice === null || !draft.connectionChoices) {
      await this.telegram.sendMessage(replyChatId, 'Responda com o número da opção.');
      return;
    }

    const connectionId = draft.connectionChoices[choice].connectionId;
    await this.setState(userId, 'DIVULGAR_MESSAGE', { ...draft, connectionId });
    await this.telegram.sendMessage(
      replyChatId,
      'Qual mensagem de divulgação? Digite o texto do post.',
    );
  }

  private async onDivulgarMessage(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    if (!draft.affiliateLinkId || !draft.connectionId) {
      await this.clearState(userId);
      await this.telegram.sendMessage(
        replyChatId,
        'Alguma informação ficou faltando. Vamos começar de novo: /divulgar',
      );
      return;
    }
    if (text.length < 3) {
      await this.telegram.sendMessage(replyChatId, 'Mensagem muito curta. Digite o texto do post.');
      return;
    }

    await this.clearState(userId);

    try {
      // O plano pode ter vencido ou mudado desde que a conversa começou: esta é a checagem que de fato impede o post.
      if (!(await this.planAccess.hasAutomationAccess(userId))) {
        await this.telegram.sendMessage(replyChatId, DIVULGAR_PLAN_REQUIRED_MESSAGE);
        return;
      }

      await this.salesPosts.create(userId, {
        message: text,
        affiliateLinkId: draft.affiliateLinkId,
        connectionIds: [draft.connectionId],
      });
      await this.telegram.sendMessage(
        replyChatId,
        'Post agendado! Acompanhe o status em Automações no painel.',
      );
    } catch (err) {
      this.logger.error(`Falha ao criar post de divulgação via bot: ${err}`);
      await this.telegram.sendMessage(
        replyChatId,
        telegramFriendlyErrorMessage(
          err,
          'Não consegui agendar a divulgação agora. Tente novamente pelo painel, em Automações.',
        ),
      );
    }
  }

  // --- colar o link no privado: gera o afiliado e divulga (a pessoa confirma antes) ---

  async startColarLink(userId: string, replyChatId: string, productUrl: string): Promise<void> {
    if (!(await this.planAccess.hasAutomationAccess(userId))) {
      await this.telegram.sendMessage(replyChatId, DIVULGAR_PLAN_REQUIRED_MESSAGE);
      return;
    }
    const template = await this.prisma.contentTemplate.findFirst({
      where: { userId, body: { contains: '{link}' } },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!template) {
      await this.telegram.sendMessage(
        replyChatId,
        'Você ainda não tem um modelo de texto com {link}. Crie um no painel, em Conteúdo, e cole o link de novo.',
      );
      return;
    }
    const lists = await this.prisma.channelList.findMany({
      where: { userId, items: { some: {} } },
      select: { id: true, name: true, _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' },
      // O plano Agência chega a 30 listas: o teto cobre todas, para nenhuma ficar fora das opções.
      take: 30,
    });
    if (lists.length === 0) {
      await this.telegram.sendMessage(
        replyChatId,
        'Você ainda não tem uma lista de canais com canais dentro. Crie uma no painel e cole o link de novo.',
      );
      return;
    }
    const listChoices = lists.map((l) => ({
      id: l.id,
      label: `${l.name} (${l._count.items} canais)`,
      name: l.name,
    }));
    const draft: WizardDraft = { colarUrl: productUrl, templateId: template.id, listChoices };
    if (listChoices.length === 1) {
      await this.askColarConfirma(userId, replyChatId, {
        ...draft,
        channelListId: listChoices[0].id,
      });
      return;
    }
    await this.setState(userId, 'COLAR_LISTA', draft);
    await this.telegram.sendMessage(
      replyChatId,
      `Em qual lista divulgar? Responda com o número:\n${this.formatChoices(listChoices.map((c) => c.label))}`,
    );
  }

  private async onColarLista(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    const choice = this.parseChoice(text, draft.listChoices?.length ?? 0);
    if (choice === null || !draft.listChoices) {
      await this.telegram.sendMessage(replyChatId, 'Responda com o número da opção.');
      return;
    }
    await this.askColarConfirma(userId, replyChatId, {
      ...draft,
      channelListId: draft.listChoices[choice].id,
    });
  }

  private async askColarConfirma(
    userId: string,
    replyChatId: string,
    draft: WizardDraft,
  ): Promise<void> {
    const label = draft.listChoices?.find((l) => l.id === draft.channelListId)?.label;
    // A chave nasce aqui: um "sim" repetido devolve o mesmo post em vez de publicar duas vezes.
    await this.setState(userId, 'COLAR_CONFIRMA', {
      ...draft,
      idempotencyKey: `tg:${randomUUID()}`,
    });
    await this.telegram.sendMessage(
      replyChatId,
      `Vou gerar seu link de afiliado e divulgar na lista ${label}. Publicar agora? Responda sim ou não.`,
    );
  }

  private async onColarConfirma(
    userId: string,
    replyChatId: string,
    text: string,
    draft: WizardDraft,
  ): Promise<void> {
    await this.clearState(userId);
    if (!/^(s|sim|y|yes)$/i.test(text.trim())) {
      await this.telegram.sendMessage(replyChatId, 'Ok, não publiquei nada.');
      return;
    }
    if (!draft.colarUrl || !draft.templateId || !draft.channelListId || !draft.idempotencyKey) {
      await this.telegram.sendMessage(
        replyChatId,
        'Alguma informação ficou faltando. Cole o link de novo.',
      );
      return;
    }
    let result: Awaited<ReturnType<ComposerService['compose']>>;
    try {
      result = await this.composer.compose(
        userId,
        {
          productUrl: draft.colarUrl,
          templateId: draft.templateId,
          channelListId: draft.channelListId,
          mode: 'publish',
        },
        draft.idempotencyKey,
      );
    } catch (err) {
      this.logger.error(`Falha ao divulgar link colado via bot: ${err}`);
      await this.telegram.sendMessage(
        replyChatId,
        telegramFriendlyErrorMessage(
          err,
          'Não consegui divulgar agora. Tente pelo painel, em Compor.',
        ),
      );
      return;
    }
    // Diz a lista que foi usada de fato: com duas escolhas seguidas, a última pergunta na tela pode não ser a gravada.
    // Só o nome: a contagem de canais da pergunta pode ter mudado até o "sim".
    const usedList = draft.listChoices?.find((l) => l.id === draft.channelListId)?.name;
    // A publicação já está na fila: falha só do aviso no Telegram não pode virar "não consegui divulgar".
    try {
      await this.telegram.sendMessage(
        replyChatId,
        `Publicação agendada${usedList ? ` na lista ${usedList}` : ''}!${'affiliateLink' in result ? ` Seu link: ${result.affiliateLink.shortUrl}` : ''}\nAcompanhe em Automações no painel.`,
      );
    } catch (err) {
      this.logger.warn(`Publicação criada, mas o aviso no Telegram falhou: ${err}`);
    }
  }

  // --- utilidades ---

  private parseChoice(text: string, count: number): number | null {
    const n = Number(text.trim());
    if (!Number.isInteger(n) || n < 1 || n > count) {
      return null;
    }
    return n - 1;
  }

  private formatChoices(labels: string[]): string {
    return labels.map((label, index) => `${index + 1}) ${label}`).join('\n');
  }

  private async setState(userId: string, step: WizardStep, draft: WizardDraft): Promise<void> {
    await this.prisma.telegramConversationState.upsert({
      where: { userId },
      create: { userId, step, draft: draft as unknown as Prisma.InputJsonValue },
      update: { step, draft: draft as unknown as Prisma.InputJsonValue },
    });
  }

  private async clearState(userId: string): Promise<void> {
    await this.prisma.telegramConversationState.deleteMany({ where: { userId } });
  }
}
